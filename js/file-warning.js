// Opened by double click (file://) the app cannot work: the browser blocks its modules and models.
if (location.protocol === 'file:') document.addEventListener('DOMContentLoaded', function () {
  var b = document.createElement('div');
  b.className = 'file-warning';
  b.textContent = 'The app cannot work when this file is opened directly: the browser blocks its code. Close this tab and double-click "Open Safety Photo Reviewer.cmd", or run "node tools/serve.mjs".';
  document.body.insertBefore(b, document.body.firstChild);
});
