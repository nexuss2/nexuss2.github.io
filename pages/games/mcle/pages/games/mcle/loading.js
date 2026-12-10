'use strict';

const mcleEmbedded = window.parent !== window && new URLSearchParams(location.search).get('mcleEmbed') === '1';
function postMcleLoading(stage, percent) {
  if (mcleEmbedded) window.parent.postMessage({type: 'mcle-loading', stage, percent}, location.origin);
}

const gameLoadingVideo = document.getElementById('game-loading-video');
const gameLoadingPlay = document.getElementById('game-loading-play');

function startGameLoadingVideo() {
  if (!gameLoadingVideo || !gameLoadingVideo.isConnected) return;
  gameLoadingVideo.play().catch((error) => {
    if (error.name === 'NotAllowedError' && gameLoadingPlay && gameLoadingVideo.isConnected && !gameLoadingVideo.error) {
      gameLoadingPlay.hidden = false;
    }
  });
}

if (gameLoadingVideo && !mcleEmbedded) {
  gameLoadingVideo.addEventListener('playing', () => {
    gameLoadingVideo.classList.add('is-playing');
    if (gameLoadingPlay) gameLoadingPlay.hidden = true;
  });
  gameLoadingVideo.addEventListener('error', () => {
    gameLoadingVideo.classList.remove('is-playing');
    if (gameLoadingPlay) gameLoadingPlay.hidden = true;
  });
  if (gameLoadingPlay) gameLoadingPlay.addEventListener('click', startGameLoadingVideo);
  gameLoadingVideo.src = gameLoadingVideo.dataset.src;
  startGameLoadingVideo();
}

const gameLoadBar = document.createElement('div');
Object.assign(gameLoadBar.style, {
  position: 'fixed',
  left: '0',
  bottom: '0',
  width: '1%',
  height: '4px',
  background: '#fff',
  zIndex: '9999',
  pointerEvents: 'none'
});
if (!mcleEmbedded) document.body.append(gameLoadBar);

window.updateGameLoadBar = function (status) {
  const percentage = /\((\d+)%\)/.exec(status || '');
  if (!percentage) return;
  const percent = Math.min(100, Number(percentage[1]));
  gameLoadBar.style.width = percent + '%';
  postMcleLoading('progress', percent);
};

window.finishGameLoadBar = function () {
  document.documentElement.classList.remove('game-loading');
  if (gameLoadingPlay) gameLoadingPlay.remove();
  if (gameLoadingVideo && gameLoadingVideo.isConnected) {
    gameLoadingVideo.pause();
    gameLoadingVideo.removeAttribute('src');
    gameLoadingVideo.load();
    gameLoadingVideo.remove();
  }
  gameLoadBar.remove();
  postMcleLoading('ready');
};
