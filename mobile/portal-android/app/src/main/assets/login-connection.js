(function () {
  if (window.__shineLoginDeadline) return;
  window.__shineLoginDeadline = true;
  var original = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = new URL(typeof input === 'string' ? input : input.url || String(input), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/api/auth/login') return original(input, init);
    var controller = new AbortController();
    var supplied = (init && init.signal) || (input && input.signal);
    var aborted = function () { controller.abort(); };
    if (supplied) {
      if (supplied.aborted) controller.abort();
      else supplied.addEventListener('abort', aborted, { once: true });
    }
    var timer;
    var deadline = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        reject(new Error('SHINE did not respond within 12 seconds. Check your connection and try again.'));
        controller.abort();
      }, 12000);
    });
    return Promise.race([original(input, Object.assign({}, init, { signal: controller.signal })), deadline])
      .catch(function (error) {
        if (error instanceof TypeError) throw new Error('Unable to reach SHINE. Check your internet connection and try again.');
        throw error;
      }).finally(function () {
        clearTimeout(timer);
        if (supplied) supplied.removeEventListener('abort', aborted);
      });
  };
})();
