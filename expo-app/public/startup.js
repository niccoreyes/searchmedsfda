/* Loaded before the app. If the app cannot start, says so and offers a reload instead of a blank page. */
addEventListener(
  'error',
  (event) => {
    // Script errors reach the window itself; a script that did not arrive reports on its own element.
    if (event.target !== window && event.target.tagName !== 'SCRIPT') return;
    // The app may still be tearing itself down when the error is reported.
    setTimeout(() => {
      const root = document.getElementById('root');
      if (!root || root.childElementCount) return;
      const message = document.createElement('div');
      message.className = 'notice';
      message.setAttribute('role', 'alert');
      message.textContent = 'Rx Builder could not start. Your saved work is not affected.';
      const button = document.createElement('button');
      button.textContent = 'Reload';
      button.addEventListener('click', () => location.reload());
      message.append(document.createElement('br'), button);
      root.append(message);
    });
  },
  true,
);
