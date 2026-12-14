// Speech-to-text behind a tiny interface so another provider can be added later.
// Uses Chrome's built-in Web Speech API (free, no key; audio goes to Google).
(function () {
  const V = (globalThis.V2C = globalThis.V2C || {});

  V.STT = {
    supported() {
      return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    },
    create(o) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const r = new SR();
      r.lang = o.lang;
      r.interimResults = true;
      r.continuous = false;
      r.maxAlternatives = 1;
      r.onresult = (e) => {
        let finalText = '';
        let interim = '';
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) finalText += res[0].transcript + ' ';
          else interim += res[0].transcript;
        }
        o.onText((finalText + interim).trim());
      };
      r.onerror = (e) => o.onError(e.error);
      r.onend = () => o.onEnd();
      return { start: () => r.start(), stop: () => r.stop() };
    },
  };
})();
