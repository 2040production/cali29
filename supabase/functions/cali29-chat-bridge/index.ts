import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CALI_URL = Deno.env.get("SUPABASE_URL")!;
const CALI_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOURNEO_URL = Deno.env.get("TOURNEO_SUPABASE_URL")!;
const TOURNEO_ANON_KEY = Deno.env.get("TOURNEO_SUPABASE_ANON_KEY")!;
const CHAT_ATTACHMENT_BUCKET = "order-chat-attachments";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const cali = createClient(CALI_URL, CALI_SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

let lastRetentionSweepAt = 0;
let retentionSweep: Promise<void> | null = null;
let lastPublicCleanupCallAt = 0;

async function removeExpiredChats() {
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const { data: expired, error } = await cali.from("order_chats")
    .select("id")
    .eq("status", "closed")
    .lt("closed_at", cutoff)
    .limit(100);
  if (error) throw new Error("retention_chat_lookup_failed");

  for (const chat of expired || []) {
    const { data: messages, error: messagesError } = await cali.from("order_chat_messages")
      .select("attachment_path")
      .eq("chat_id", chat.id)
      .not("attachment_path", "is", null);
    if (messagesError) continue;
    const paths = [...new Set((messages || []).map((row) => row.attachment_path).filter(Boolean))];
    if (paths.length) {
      const { error: storageError } = await cali.storage.from(CHAT_ATTACHMENT_BUCKET).remove(paths);
      if (storageError) {
        console.error("CALI29 retention attachment cleanup failed:", storageError.message);
        continue;
      }
    }
    const { error: deleteError } = await cali.from("order_chats").delete()
      .eq("id", chat.id).eq("status", "closed").lt("closed_at", cutoff);
    if (deleteError) console.error("CALI29 retention chat cleanup failed:", deleteError.message);
  }
}

async function runRetentionSweepIfDue() {
  if (Date.now() - lastRetentionSweepAt < 6 * 60 * 60 * 1000) return;
  if (!retentionSweep) {
    retentionSweep = removeExpiredChats().then(() => { lastRetentionSweepAt = Date.now(); })
      .finally(() => { retentionSweep = null; });
  }
  await retentionSweep;
}

async function withSignedAttachmentUrls<T extends { attachment_path?: string | null }>(messages: T[]) {
  const paths = [...new Set(messages.map((message) => message.attachment_path).filter((path): path is string => Boolean(path)))];
  const { data, error } = paths.length
    ? await cali.storage.from(CHAT_ATTACHMENT_BUCKET).createSignedUrls(paths, 60 * 60)
    : { data: [], error: null };
  const urls = new Map((error ? [] : data || []).map((item) => [item.path, item.signedUrl]));
  return messages.map((message) => ({
    ...message,
    attachment_url: message.attachment_path ? urls.get(message.attachment_path) || null : null,
  }));
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const body = await request.json();
    const action = String(body?.action || "");
    if (action === "cleanup_expired") {
      if (Date.now() - lastPublicCleanupCallAt < 60_000) return json({ error: "cleanup_rate_limited" }, 429);
      lastPublicCleanupCallAt = Date.now();
      await removeExpiredChats();
      lastRetentionSweepAt = Date.now();
      return json({ ok: true });
    }

    const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "authentication_required" }, 401);

    const tourneo = createClient(TOURNEO_URL, TOURNEO_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await tourneo.auth.getUser(token);
    const user = authData.user;
    if (authError || !user) {
      console.error("TOURNEO session verification failed", {
        status: authError?.status,
        code: authError?.code,
        message: authError?.message,
      });
      return json({ error: "invalid_tourneo_session" }, 401);
    }

    const { data: profile, error: profileError } = await tourneo
      .from("profiles")
      .select("role,active,full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || !profile?.active || !["admin", "driver"].includes(profile.role)) {
      return json({ error: "active_tourneo_account_required" }, 403);
    }

    try { await runRetentionSweepIfDue(); }
    catch (error) { console.error("CALI29 retention sweep deferred:", error); }

    const orderId = typeof body?.tourneo_order_id === "string" ? body.tourneo_order_id : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!action) return json({ error: "action_required" }, 400);

    const isAdmin = profile.role === "admin";
    const isDriver = profile.role === "driver";
    const loadTourneoOrder = async (id: string) => {
      if (!id) throw new Error("tourneo_order_required");
      const { data, error } = await tourneo
        .from("orders")
        .select("id,source_system,external_reference,assigned_driver_id,tour_id,status,order_number")
        .eq("id", id)
        .maybeSingle();
      if (!error && !data && isAdmin) {
        const { data: inbox, error: lookup } = await tourneo.from("cali29_confirmed_orders")
          .select("id,external_reference,workflow_status,archived_at,customer_id")
          .eq("id", id).maybeSingle();
        if (lookup || !inbox) throw new Error("order_not_available");
        const active = !inbox.archived_at && ["pending","validated"].includes(inbox.workflow_status);
        return { id, order_number: inbox.external_reference, cali29_external_reference: inbox.external_reference,
          status: active ? "pending" : "cancelled", assigned_driver_id: null, tour_id: null,
          inbox: true, customer: inbox.customer_id, canOpen: active && inbox.workflow_status === "pending" };
      }
      if (error || !data) throw new Error("order_not_available");
      if (!isAdmin && (!isDriver || data.assigned_driver_id !== user.id)) {
        throw new Error("order_not_assigned_to_user");
      }
      if (data.source_system === "cali29" && data.external_reference) {
        return { ...data, cali29_external_reference: data.external_reference };
      }
      if (data.source_system !== "tourneo") throw new Error("order_not_available");
      const { data: link, error: linkError } = await tourneo
        .from("cali29_confirmed_orders")
        .select("external_reference")
        .eq("linked_tourneo_order_id", data.id)
        .maybeSingle();
      if (linkError || !link?.external_reference) throw new Error("order_not_available");
      return { ...data, cali29_external_reference: link.external_reference };
    };

    const reconcileAssignment = async (chat: any, order: any) => {
      if (!order?.assigned_driver_id || chat.tourneo_driver_id === order.assigned_driver_id) return chat;
      const { data: changed, error } = await cali.from("order_chats")
        .update({ tourneo_driver_id: order.assigned_driver_id, updated_at: new Date().toISOString() })
        .eq("id", chat.id).or(`tourneo_driver_id.is.null,tourneo_driver_id.neq.${order.assigned_driver_id}`)
        .select("id").maybeSingle();
      if (error) throw new Error("chat_assignment_update_failed");
      if (!changed) return { ...chat, tourneo_driver_id: order.assigned_driver_id };
      if (chat.tourneo_driver_id) {
        const { data: driver } = await tourneo.from("profiles").select("full_name").eq("id", order.assigned_driver_id).maybeSingle();
        const { error: messageError } = await cali.from("order_chat_messages").insert({
          chat_id: chat.id, sender_role: "system", sender_id: null, sender_name: "TOURNEO",
          body: `La commande est maintenant attribuée à ${driver?.full_name || "un nouveau livreur"}. Les accès de l’ancien livreur ont été retirés.`,
        });
        if (messageError) throw new Error("chat_assignment_notice_failed");
      }
      return { ...chat, tourneo_driver_id: order.assigned_driver_id };
    };

    const closeIfTerminal = async (chat: any, status: string) => {
      const reason = status === "delivered" ? "delivered" : status === "cancelled" ? "cancelled" : null;
      if (reason && chat.status === "open") {
        const { error } = await cali.from("order_chats").update({
          status: "closed",
          close_reason: reason,
          closed_by: user.id,
          closed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq("id", chat.id).eq("status", "open");
        if (error) throw new Error("chat_close_failed");
        return { ...chat, status: "closed", close_reason: reason };
      }
      return chat;
    };

    // Resolve only admin inbox rows. Assignment owns the permanent Tourneo ID.
    const pendingChats = async (rows: any[]) => {
      if (!isAdmin) return [];
      const result: any[] = [];
      const refs = [...new Set(rows.map(r => r.external_reference).filter(Boolean))];
      for (let i = 0; i < refs.length; i += 60) {
        const { data, error } = await cali.from("order_chats")
          .select("id,order_id,tourneo_order_id,tourneo_order_reference,tourneo_driver_id,driver_last_read_at,admin_last_read_at,customer_last_read_at,status,opened_at,closed_at,close_reason,orders!inner(order_number,customer_name,customer_id)")
          .is("tourneo_order_id", null).is("deleted_at", null)
          .in("orders.order_number", refs.slice(i, i + 60));
        if (error) throw new Error("chat_lookup_failed");
        for (const chat of data as any[]) {
          const { customer_id, ...details } = chat.orders;
          const matches = rows.filter(r => customer_id && r.customer_id === customer_id && r.external_reference === details.order_number);
          if (matches.length === 1) result.push({ ...chat, orders: details,
            tourneo_order_id: matches[0].id, tourneo_order_reference: details.order_number });
        }
      }
      return result;
    };

    if (action === "list") {
      let orders: any[] = [];
      let pending: any[] = [];
      if (isDriver) {
        const { data: importedOrders, error: importedError } = await tourneo.from("orders")
          .select("id,external_reference,assigned_driver_id,status,order_number")
          .eq("assigned_driver_id", user.id)
          .eq("source_system", "cali29")
          .limit(500);
        const { data: linkedRows, error: linkedRowsError } = await tourneo
          .from("cali29_confirmed_orders")
          .select("linked_tourneo_order_id")
          .not("linked_tourneo_order_id", "is", null)
          .limit(500);
        if (importedError || linkedRowsError) throw new Error("tourneo_orders_unavailable");
        const linkedIds = (linkedRows || []).map((row) => row.linked_tourneo_order_id).filter(Boolean);
        const { data: linkedOrders, error: linkedOrdersError } = linkedIds.length
          ? await tourneo.from("orders").select("id,external_reference,assigned_driver_id,status,order_number")
            .in("id", linkedIds).eq("assigned_driver_id", user.id).limit(500)
          : { data: [], error: null };
        if (linkedOrdersError) throw new Error("tourneo_orders_unavailable");
        orders = [...(importedOrders || []), ...(linkedOrders || [])];
      } else {
        const importedOrdersQuery = tourneo
          .from("orders")
          .select("id,external_reference,assigned_driver_id,status,order_number")
          .eq("source_system", "cali29")
          .not("external_reference", "is", null);
      const { data: linkedRows, error: linkedRowsError } = await tourneo
        .from("cali29_confirmed_orders")
        .select("linked_tourneo_order_id")
        .not("linked_tourneo_order_id", "is", null)
        .limit(500);
      if (linkedRowsError) throw new Error("tourneo_orders_unavailable");
      const linkedIds = (linkedRows || []).map((row) => row.linked_tourneo_order_id).filter(Boolean);
      const linkedOrdersPromise = linkedIds.length
        ? tourneo.from("orders").select("id,assigned_driver_id,status,order_number")
          .in("id", linkedIds).limit(500)
        : Promise.resolve({ data: [], error: null });
      const [importedResult, linkedResult] = await Promise.all([
        importedOrdersQuery.limit(500),
        linkedOrdersPromise,
      ]);
      if (importedResult.error || linkedResult.error) throw new Error("tourneo_orders_unavailable");
        orders = [...(importedResult.data || []), ...(linkedResult.data || [])];
      }
      if (isAdmin) {
        const { data: inbox, error } = await tourneo.from("cali29_confirmed_orders")
          .select("id,external_reference,workflow_status,customer_id").is("archived_at", null)
          .in("workflow_status", ["pending","validated"]).order("received_at", { ascending: false }).limit(300);
        if (error) throw new Error("tourneo_orders_unavailable");
        pending = inbox;
        orders.push(...inbox.map(row => ({ id: row.id, order_number: row.external_reference, status: "pending" })));
      }
      const ids = [...new Set(orders.map((order) => order.id))];
      if (!ids.length) return json({ chats: [] });

      const { data: chats, error: chatsError } = await cali
        .from("order_chats")
        .select("id,order_id,tourneo_order_id,tourneo_order_reference,tourneo_driver_id,driver_last_read_at,status,opened_at,closed_at,close_reason,orders(order_number,customer_name)")
        .in("tourneo_order_id", ids)
        .is("deleted_at", null)
        .order("opened_at", { ascending: false });
      if (chatsError) throw new Error("chats_unavailable");

      const extra = await pendingChats(pending);
      if (extra.length) {
        chats.push(...extra);
        chats.sort((a,b) => Date.parse(b.opened_at) - Date.parse(a.opened_at));
      }
      const byId = new Map((orders || []).map((order) => [order.id, order]));
      const updatedChats = await Promise.all((chats || []).map(async (chat) => {
        const order = byId.get(chat.tourneo_order_id);
        if (!order) return chat;
        const closed = await closeIfTerminal(chat, order.status);
        return closed.status === "open" ? await reconcileAssignment(closed, order) : closed;
      }));
      if (isDriver && updatedChats.length) {
        const chatIds = updatedChats.map((chat) => chat.id);
        const { data: unreadMessages, error: unreadError } = await cali.from("order_chat_messages")
          .select("chat_id,created_at,sender_role").in("chat_id", chatIds).neq("sender_role", "driver").limit(2000);
        if (unreadError) throw new Error("chat_unread_count_failed");
        const unreadByChat = new Map<string, number>();
        (unreadMessages || []).forEach((message) => {
          const chat = updatedChats.find((item) => item.id === message.chat_id);
          const since = chat?.driver_last_read_at || chat?.opened_at;
          if (since && new Date(message.created_at) > new Date(since)) unreadByChat.set(message.chat_id, (unreadByChat.get(message.chat_id) || 0) + 1);
        });
        const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
        return json({ chats: updatedChats
          .filter((chat) => !chat.closed_at || new Date(chat.closed_at).getTime() >= cutoff)
          .map((chat) => ({ ...chat, unread_count: unreadByChat.get(chat.id) || 0 })) });
      }
      const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
      return json({ chats: updatedChats.filter((chat) => !chat.closed_at || new Date(chat.closed_at).getTime() >= cutoff) });
    }

    if (action === "open") {
      if (!isAdmin) return json({ error: "admin_required" }, 403);
      const order = await loadTourneoOrder(orderId);
      if ("inbox" in order ? !order.canOpen : !order.tour_id || !["assigned", "in_delivery", "not_delivered"].includes(order.status)) {
        return json({ error: "order_not_assigned_yet" }, 409);
      }
      if (["delivered", "cancelled"].includes(order.status)) return json({ error: "order_already_closed" }, 409);
      const caliOrderReference = order.cali29_external_reference;
      if (!caliOrderReference) return json({ error: "external_order_reference_missing" }, 409);

      const { data: caliOrder, error: caliOrderError } = await cali
        .from("orders")
        .select("id,customer_id,status")
        .eq("order_number", caliOrderReference)
        .maybeSingle();
      if (caliOrderError || !caliOrder?.customer_id) return json({ error: "connected_customer_required" }, 409);
      if ("inbox" in order && order.customer !== caliOrder.customer_id)
        return json({ error: "connected_customer_required" }, 409);
      if (caliOrder.status === "cancelled") return json({ error: "order_cancelled_in_cali29" }, 409);

      const existingResponse = async () => {
        const { data: existing, error } = await cali.from("order_chats")
          .select("id,status,deleted_at,tourneo_order_id").eq("order_id", caliOrder.id).maybeSingle();
        if (error) throw new Error("chat_lookup_failed");
        if (!existing) return null;
        if (existing.deleted_at) return json({ error: "chat_deleted" }, 404);
        if (existing.tourneo_order_id && existing.tourneo_order_id !== order.id)
          return json({ error: "chat_assignment_changed" }, 409);
        if (existing.status === "closed") return json({ error: "chat_already_closed", chat_id: existing.id }, 409);
        return json({ chat: { id: existing.id, status: existing.status }, already_open: true });
      };
      const prior = await existingResponse();
      if (prior) return prior;

      const { data: chat, error: insertError } = await cali
        .from("order_chats")
        .insert({
          order_id: caliOrder.id,
          tourneo_order_id: order.id,
          tourneo_order_reference: order.order_number,
          opened_by: user.id,
        })
        .select("id,status,opened_at,closed_at,close_reason")
        .single();
      if (insertError?.code === "23505") {
        const concurrent = await existingResponse();
        if (concurrent) return concurrent;
      }
      if (insertError) throw new Error("chat_open_failed");
      return json({ chat, already_open: false });
    }

      if (action === "messages" || action === "read" || action === "send" || action === "send_attachment" || action === "close" || action === "delete") {
      const order = await loadTourneoOrder(orderId);
      let { data: foundChat, error: chatError } = await cali
        .from("order_chats")
        .select("id,order_id,tourneo_order_id,tourneo_order_reference,tourneo_driver_id,driver_last_read_at,admin_last_read_at,customer_last_read_at,deleted_at,status,opened_at,closed_at,close_reason")
        .eq("tourneo_order_id", order.id)
        .maybeSingle();
      if (!chatError && !foundChat && isAdmin && "inbox" in order && order.status === "pending") {
        const matches = await pendingChats([{ id: order.id, customer_id: order.customer, external_reference: order.cali29_external_reference }]);
        if (matches.length === 1) foundChat = matches[0];
      }
      if (chatError || !foundChat) return json({ error: "chat_not_found" }, 404);
      if (foundChat.deleted_at) return json({ error: "chat_deleted" }, 404);
      if (action === "delete") {
        if (!isAdmin) return json({ error: "admin_required" }, 403);
        const now = new Date().toISOString();
        const { data: deleted, error: deleteError } = await cali.from("order_chats")
          .update({
            deleted_at: now,
            status: "closed",
            close_reason: "admin",
            closed_by: user.id,
            closed_at: foundChat.closed_at || now,
            updated_at: now,
          })
          .eq("id", foundChat.id)
          .is("deleted_at", null)
          .select("id")
          .maybeSingle();
        if (deleteError) throw new Error("chat_delete_failed");
        if (!deleted) return json({ error: "chat_already_deleted" }, 404);
        return json({ ok: true });
      }
      let chat = await closeIfTerminal(foundChat, order.status);

      if (action === "close") {
        if (!isAdmin) return json({ error: "admin_required" }, 403);
        const reason = String(body?.reason || "");
        const valid = reason === "delivered" ? order.status === "delivered" : reason === "cancelled" ? order.status === "cancelled" : false;
        if (!valid) return json({ error: "order_not_in_terminal_state" }, 409);
        if (chat.status === "open") {
          const { data: updated, error } = await cali
            .from("order_chats")
            .update({ status: "closed", close_reason: reason, closed_by: user.id, closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq("id", chat.id)
            .select("id,status,opened_at,closed_at,close_reason")
            .single();
          if (error) throw new Error("chat_close_failed");
          chat = updated;
        }
        return json({ chat });
      }

      if (action === "send_attachment") {
        if (chat.status !== "open" || ["delivered", "cancelled"].includes(order.status)) {
          return json({ error: "chat_closed" }, 409);
        }
        const mime = String(body?.image_mime || "");
        const base64 = String(body?.image_base64 || "");
        const caption = typeof body?.message === "string" ? body.message.trim().slice(0, 500) : "";
        const extension = mime === "image/webp" ? "webp" : mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "";
        if (!extension || !base64 || base64.length > 1_500_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
          return json({ error: "invalid_attachment" }, 400);
        }
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        if (bytes.byteLength > 1_048_576) return json({ error: "attachment_too_large" }, 413);
        const path = `${chat.id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await cali.storage.from(CHAT_ATTACHMENT_BUCKET)
          .upload(path, bytes, { contentType: mime, upsert: false });
        if (uploadError) throw new Error("attachment_upload_failed");

        const senderRole = isDriver ? "driver" : "admin";
        const { data: sent, error: sendError } = await cali.from("order_chat_messages")
          .insert({
            chat_id: chat.id, sender_role: senderRole, sender_id: user.id,
            sender_name: profile.full_name || senderRole,
            body: caption || "Photo", attachment_path: path,
          })
          .select("id,chat_id,sender_role,sender_id,sender_name,body,created_at,attachment_path")
          .single();
        if (sendError) {
          await cali.storage.from(CHAT_ATTACHMENT_BUCKET).remove([path]);
          throw new Error("attachment_message_send_failed");
        }
        if (isDriver) {
          const { data: caliOrder } = await cali.from("orders").select("shop_id,order_number").eq("id", chat.order_id).maybeSingle();
          if (caliOrder) {
            const { error: notificationError } = await cali.from("admin_notifications").insert({
              shop_id: caliOrder.shop_id, event_type: "new_message", order_id: chat.order_id, chat_id: chat.id,
              title: `Photo du livreur · ${caliOrder.order_number}`, body: (caption || "Photo envoyée").slice(0, 180), dedupe_key: `message:${sent.id}`,
            });
            if (notificationError) console.warn("Notification photo livreur non créée:", notificationError.message);
          }
        }
        const [messageWithUrl] = await withSignedAttachmentUrls([sent]);
        return json({ message: messageWithUrl });
      }

      if (action === "send") {
        if (chat.status !== "open" || ["delivered", "cancelled"].includes(order.status)) {
          return json({ error: "chat_closed" }, 409);
        }
        if (!message || message.length > 2000) return json({ error: "invalid_message" }, 400);
        const senderRole = isDriver ? "driver" : "admin";
        const { data: sent, error: sendError } = await cali
          .from("order_chat_messages")
          .insert({ chat_id: chat.id, sender_role: senderRole, sender_id: user.id, sender_name: profile.full_name || senderRole, body: message })
          .select("id,chat_id,sender_role,sender_id,sender_name,body,created_at")
          .single();
        if (sendError) throw new Error("message_send_failed");
        if (isDriver) {
          const { data: caliOrder } = await cali.from("orders").select("shop_id,order_number").eq("id", chat.order_id).maybeSingle();
          if (caliOrder) {
            const { error: notificationError } = await cali.from("admin_notifications").insert({
              shop_id: caliOrder.shop_id, event_type: "new_message", order_id: chat.order_id, chat_id: chat.id,
              title: `Nouveau message livreur · ${caliOrder.order_number}`, body: message.slice(0, 180), dedupe_key: `message:${sent.id}`,
            });
            if (notificationError) console.warn("Notification message livreur non créée:", notificationError.message);
          }
        }
        return json({ message: sent });
      }

      if (action === "read" && (isDriver || isAdmin)) {
        const { error } = await cali.from("order_chats")
          .update(isDriver ? { driver_last_read_at: new Date().toISOString() } : { admin_last_read_at: new Date().toISOString() }).eq("id", chat.id);
        if (error) throw new Error("chat_read_update_failed");
      }

      const { data: messages, error: messagesError } = await cali
        .from("order_chat_messages")
        .select("id,chat_id,sender_role,sender_id,sender_name,body,created_at,attachment_path")
        .eq("chat_id", chat.id)
        .order("created_at", { ascending: true })
        .limit(500);
      if (messagesError) throw new Error("messages_unavailable");
      if (chat.closed_at && new Date(chat.closed_at).getTime() < Date.now() - 90 * 24 * 60 * 60 * 1000) {
        return json({ error: "chat_expired" }, 404);
      }
      const ids=(messages||[]).map(m=>m.id);
      const {data:reads,error:readError}=ids.length ? await cali.from("order_message_first_reads")
        .select("message_id,reader_role,read_at").in("message_id",ids).order("read_at",{ascending:true}) : {data:[],error:null};
      if(readError)throw new Error("receipt_unavailable");
      const enriched=(messages||[]).map(m=>({...m,read_at:(reads||[]).find(r=>r.message_id===m.id &&
        (m.sender_role==="customer"?r.reader_role!=="customer":r.reader_role==="customer"))?.read_at||null}));
      return json({ chat, messages: await withSignedAttachmentUrls(enriched) });
    }

    return json({ error: "action_not_supported" }, 400);
  } catch (error) {
    console.error("CALI29 chat bridge:", error);
    return json({ error: error instanceof Error ? error.message : "unexpected_error" }, 400);
  }
});
