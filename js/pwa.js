(() => {
  'use strict';

  let installPrompt = null;
  let helpDialog = null;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  function updateButtons() {
    document.querySelectorAll('[data-cali-install]').forEach(button => {
      button.hidden = isInstalled();
    });
  }

  function ensureHelpDialog() {
    if (helpDialog) return helpDialog;
    helpDialog = document.createElement('dialog');
    helpDialog.className = 'cali-install-dialog';
    helpDialog.setAttribute('aria-labelledby', 'cali-install-title');
    helpDialog.innerHTML = `
      <div class="cali-install-dialog__header">
        <span class="cali-install-dialog__eyebrow">CALI29 · APPLICATION WEB</span>
        <button type="button" class="cali-install-dialog__close" aria-label="Fermer">×</button>
      </div>
      <h2 id="cali-install-title">Installer CALI29</h2>
      <p class="cali-install-dialog__intro"></p>
      <ol class="cali-install-dialog__steps"></ol>
      <p class="cali-install-dialog__note">Une connexion Internet reste nécessaire pour commander et consulter les informations synchronisées de ton compte.</p>
      <div class="cali-install-dialog__actions"><button type="button" class="cali-install-dialog__done">Compris</button></div>`;
    document.body.appendChild(helpDialog);
    const close = () => helpDialog.close();
    helpDialog.querySelector('.cali-install-dialog__close').addEventListener('click', close);
    helpDialog.querySelector('.cali-install-dialog__done').addEventListener('click', close);
    helpDialog.addEventListener('click', event => {
      if (event.target === helpDialog) close();
    });
    return helpDialog;
  }

  function showInstallHelp() {
    const dialog = ensureHelpDialog();
    const intro = dialog.querySelector('.cali-install-dialog__intro');
    const list = dialog.querySelector('.cali-install-dialog__steps');
    const steps = isIOS()
      ? [
          ['Ouvre CALI29 dans Safari', 'L’installation iPhone se fait depuis Safari.'],
          ['Appuie sur Partager', 'C’est le bouton carré avec la flèche vers le haut.'],
          ['Choisis « Sur l’écran d’accueil »', 'Fais défiler les options si nécessaire, puis appuie sur Ajouter.']
        ]
      : [
          ['Ouvre le menu du navigateur', 'Le bouton se trouve généralement en haut ou en bas de l’écran.'],
          ['Choisis l’installation', 'Appuie sur « Installer l’application » ou « Ajouter à l’écran d’accueil ».'],
          ['Confirme', 'L’icône CALI29 apparaîtra sur l’écran d’accueil de ton appareil.']
        ];
    intro.textContent = isIOS()
      ? 'Ajoute CALI29 à ton écran d’accueil en quelques étapes.'
      : 'Si ton navigateur ne propose pas l’installation automatique, suis ces étapes.';
    list.replaceChildren(...steps.map(([title, detail], index) => {
      const item = document.createElement('li');
      const number = document.createElement('span');
      const text = document.createElement('div');
      const strong = document.createElement('strong');
      const small = document.createElement('small');
      number.textContent = String(index + 1);
      strong.textContent = title;
      small.textContent = detail;
      text.append(strong, small);
      item.append(number, text);
      return item;
    }));
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.cali-install-dialog__close').focus();
  }

  async function installApp() {
    if (isInstalled()) return;
    if (isIOS() || !installPrompt) {
      showInstallHelp();
      return;
    }
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice?.outcome === 'accepted') updateButtons();
    } catch (error) {
      console.warn('Installation CALI29 indisponible dans ce navigateur.', error);
      showInstallHelp();
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    updateButtons();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-cali-install]');
    if (button) void installApp();
  });
  document.addEventListener('DOMContentLoaded', updateButtons);
  if (document.readyState !== 'loading') updateButtons();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js?v=20261216-network-fallback-1', {
        scope: './',
        updateViaCache: 'none'
      }).then(registration => {
        console.info('CALI29 PWA prête.', registration.scope);
      }).catch(error => {
        console.error('Installation de l’application CALI29 indisponible :', error);
      });
    });
  }
})();
