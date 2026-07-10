import { navigateTo, context, requestExpandedMode } from '@devvit/web/client';

const startButton = document.getElementById('start-button') as HTMLButtonElement;
const titleElement = document.getElementById('title') as HTMLHeadingElement;
const blurbElement = document.getElementById('blurb') as HTMLParagraphElement;

startButton.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});

document.getElementById('docs-link')?.addEventListener('click', () => {
  navigateTo('https://developers.reddit.com/docs');
});

function init() {
  const name = context.username ?? 'friend';
  titleElement.textContent = 'Skipping Stones';
  blurbElement.textContent = `${name} — the paint studio is open. Drop into today’s session.`;
}

init();
