import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CALI_URL = Deno.env.get("SUPABASE_URL")!;
const CALI_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOURNEO_URL = Deno.env.get("TOURNEO_SUPABASE_URL")!;
const TOURNEO_ANON_KEY = Deno.env.get("TOURNEO_SUPABASE_ANON_KEY")!;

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

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "authentication_required" }, 401);

    const tourneo = createClient(TOURNEO_URL, TOURNEO_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await tourneo.auth.getUser(token);
    const user = authData.user;
    if (authError || !user) return json({ error: "invalid_tourneo_session" }, 401);

    const { data: profile, error: profileError } = await tourneo
      .from("profiles")
      .select("role,active,full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || !profile?.active || profile.role !== "admin") {
      return json({ error: "active_tourneo_account_required" }, 403);
    }

    const body = await request.json();
    const action = String(body?.action || "");
    const orderId = typeof body?.tourneo_order_id === "string" ? body.tourneo_order_id : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!action) return json({ error: "action_required" }, 400);

    const isAdmin = profile.role === "admin";
    const loadTourneoOrder = async (id: string) => {
      if (!id) throw new Error("tourneo_order_required");
      const { data, error } = await tourneo
        .from("orders")
        .select("id,source_system,external_reference,cali29_order_reference,assigned_driver_id,tour_id,status,order_number")
        .eq("id", id)
        .maybeSingle();
      if (error || !data) throw new Error("order_not_available");
      if (!isAdmin) throw new Error("admin_required");
      if (data.source_system === "cali29" && data.external_reference) {
        return { ...data, cali29_external_reference: data.cali29_order_reference || data.external_reference };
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

    if (action === "list") {
      let importedOrdersQuery = tourneo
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
      const orders = [...(importedResult.data || []), ...(linkedResult.data || [])];
      const ids = (orders || []).map((order) => order.id);
      if (!ids.length) return json({ chats: [] });

      const { data: chats, error: chatsError } = await cali
        .from("order_chats")
        .select("id,order_id,tourneo_order_id,tourneo_order_reference,status,opened_at,closed_at,close_reason,orders(order_number,customer_name)")
        .in("tourneo_order_id", ids)
        .order("opened_at", { ascending: false });
      if (chatsError) throw new Error("chats_unavailable");

      const byId = new Map((orders || []).map((order) => [order.id, order]));
      const updatedChats = await Promise.all((chats || []).map(async (chat) => {
        const order = byId.get(chat.tourneo_order_id);
        return order ? await closeIfTerminal(chat, order.status) : chat;
      }));
      return json({ chats: updatedChats });
    }

    if (action === "open") {
      if (!isAdmin) return json({ error: "admin_required" }, 403);
      const order = await loadTourneoOrder(orderId);
      if (!order.tour_id || !["assigned", "in_delivery", "not_delivered"].includes(order.status)) {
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
      if (caliOrder.status === "cancelled") return json({ error: "order_cancelled_in_cali29" }, 409);

      const { data: existing, error: existingError } = await cali
        .from("order_chats")
        .select("id,status")
        .eq("tourneo_order_id", order.id)
        .maybeSingle();
      if (existingError) throw new Error("chat_lookup_failed");
      if (existing) {
        if (existing.status === "closed") return json({ error: "chat_already_closed", chat_id: existing.id }, 409);
        return json({ chat: existing, already_open: true });
      }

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
      if (insertError) throw new Error("chat_open_failed");
      return json({ chat, already_open: false });
    }

    if (action === "messages" || action === "send" || action === "close") {
      const order = await loadTourneoOrder(orderId);
      const { data: foundChat, error: chatError } = await cali
        .from("order_chats")
        .select("id,order_id,tourneo_order_id,tourneo_order_reference,status,opened_at,closed_at,close_reason")
        .eq("tourneo_order_id", order.id)
        .maybeSingle();
      if (chatError || !foundChat) return json({ error: "chat_not_found" }, 404);
      let chat = await closeIfTerminal(foundChat, order.status);

      if (action === "close") {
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

      if (action === "send") {
        if (chat.status !== "open" || ["delivered", "cancelled"].includes(order.status)) {
          return json({ error: "chat_closed" }, 409);
        }
        if (!message || message.length > 2000) return json({ error: "invalid_message" }, 400);
        const senderRole = "admin";
        const { data: sent, error: sendError } = await cali
          .from("order_chat_messages")
          .insert({ chat_id: chat.id, sender_role: senderRole, sender_id: user.id, sender_name: profile.full_name || senderRole, body: message })
          .select("id,chat_id,sender_role,sender_id,sender_name,body,created_at")
          .single();
        if (sendError) throw new Error("message_send_failed");
        return json({ message: sent });
      }

      const { data: messages, error: messagesError } = await cali
        .from("order_chat_messages")
        .select("id,chat_id,sender_role,sender_id,sender_name,body,created_at")
        .eq("chat_id", chat.id)
        .order("created_at", { ascending: true })
        .limit(500);
      if (messagesError) throw new Error("messages_unavailable");
      return json({ chat, messages: messages || [] });
    }

    return json({ error: "action_not_supported" }, 400);
  } catch (error) {
    console.error("CALI29 chat bridge:", error);
    return json({ error: error instanceof Error ? error.message : "unexpected_error" }, 400);
  }
});
