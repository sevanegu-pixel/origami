// Posé par l'appli Android dans les cadres de la Compta et dans sa page principale (github.io).
(function () {
  if (window.__comptaCamera) return;
  window.__comptaCamera = 1;
  // Caméra (30.11) : avant que la page ouvre la caméra, l'appli demande la permission d'Android (la WebView ne le
  //    faisait pas toujours) ; si la caméra reste refusée faute de permission, l'appli propose d'ouvrir ses réglages.
  function brancherCamera() {
    var md = navigator.mediaDevices, T = window.ComptaTel;
    if (!md || !md.getUserMedia || md.__comptaTel || !T || !T.demanderCamera) return;
    var gum = md.getUserMedia.bind(md);
    function permission() {
      return new Promise(function (fin) {
        try { if (T.cameraPermise()) return fin(); T.demanderCamera(); } catch (e) { return fin(); }
        var n = 0;
        (function attendre() {
          var e = "non";
          try { e = T.etatCamera(); } catch (x) {}
          if (e === "attente" && n++ < 900) return setTimeout(attendre, 200);
          fin();
        })();
      });
    }
    md.getUserMedia = function (c) {
      if (!c || !c.video) return gum(c);
      return permission().then(function () { return gum(c); }).catch(function (e) {
        if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) { try { T.cameraRefusee(e.name + ": " + (e.message || "")); } catch (x) {} }
        throw e;
      });
    };
    md.__comptaTel = 1;
  }
  brancherCamera();
})();
