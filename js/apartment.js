const tourDialog = document.querySelector('#apartment-tour');
for (const button of document.querySelectorAll('[data-apartment]')) {
  button.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.title = button.closest('article').querySelector('h2').textContent + ' in 3D';
    frame.src = button.dataset.apartment === 'rishikesh' ? 'rishikesh.html' : 'tours/index.html?stay=' + button.dataset.apartment;
    tourDialog.replaceChildren(frame);
    tourDialog.showModal();
    frame.focus();
  });
}
window.addEventListener('message', event => {
  if (event.origin === location.origin && event.source === tourDialog.firstChild?.contentWindow && event.data === 'close-tour') tourDialog.close();
});
tourDialog.addEventListener('close', () => tourDialog.replaceChildren());
