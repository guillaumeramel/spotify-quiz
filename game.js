// ===== Chargement des morceaux =====
let TRACKS = [];
fetch('tracks.json')
  .then(r => r.json())
  .then(data => { TRACKS = data.tracks.filter(t => t.title && t.artist); });

// ===== Constantes =====
const GAME_DURATION = 4 * 60;      // 4 minutes
const TRACK_DURATION = 30;         // 30 secondes par extrait

// ===== État =====
let queue = [], current = null, audioInfo = null;
let score = 0, found = 0, played = 0;
let gameTimer = null, trackTimer = null;
let gameRemaining = GAME_DURATION, trackRemaining = TRACK_DURATION;
let titleFound = false, artistFound = false;

// ===== DOM =====
const $ = id => document.getElementById(id);
const player = $('player');

// ===== Utilitaires de comparaison =====
function normalize(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')  // accents
    .replace(/&/g, 'et')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Distance de Levenshtein
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return Math.max(m, n);
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
  return d[m][n];
}

// Retire un mot "en trop" de 1 à 3 lettres (fin, début ou milieu) si ça fait matcher
function withoutExtraWord(userNorm, targetNorm) {
  const words = userNorm.split(' ');
  for (let i = 0; i < words.length; i++) {
    if (words[i].length >= 1 && words[i].length <= 3) {
      const candidate = words.slice(0, i).concat(words.slice(i + 1)).join(' ').trim();
      if (candidate && candidate === targetNorm) return true;
      // variante : mot en trop + 1 erreur de lettre
      if (candidate && levenshtein(candidate, targetNorm) <= 1) return true;
    }
  }
  return false;
}

// Une entrée utilisateur matche-t-elle une cible ?
function matches(userAnswer, targets) {
  const u = normalize(userAnswer);
  if (!u) return false;
  return targets.some(target => {
    const t = normalize(target);
    if (!t) return false;
    if (u === t) return true;
    // une erreur d'une lettre acceptée
    if (levenshtein(u, t) <= 1) return true;
    // un mot en trop de 1 à 3 lettres accepté
    if (withoutExtraWord(u, t)) return true;
    return false;
  });
}

function targetsFor(track, kind) {
  // On accepte chaque artiste séparément ou la liste complète
  if (kind === 'artist') return track.artist.split(/,|&|feat\.?|featuring|avec /i);
  return [track.title];
}

// ===== Récupération pochette + extrait (iTunes via JSONP, sans clé API) =====
function itunesSearch(term) {
  return new Promise((resolve) => {
    const cb = 'itunesCb' + Math.random().toString(36).slice(2);
    const script = document.createElement('script');
    const cleanup = () => { delete window[cb]; script.remove(); };
    window[cb] = (data) => { cleanup(); resolve(data); };
    script.src = 'https://itunes.apple.com/search?term=' +
      encodeURIComponent(term) + '&media=music&entity=song&limit=5&callback=' + cb;
    script.onerror = () => { cleanup(); resolve(null); };
    document.body.appendChild(script);
    setTimeout(() => { cleanup(); resolve(null); }, 8000);
  });
}

async function fetchAudioInfo(track) {
  const data = await itunesSearch(`${track.artist.split(',')[0]} ${track.title}`);
  const results = (data && data.results) || [];
  const best = results.find(r => matches(r.trackName, [track.title])) || results[0];
  if (!best) return { preview: null, cover: null };
  return {
    preview: best.previewUrl || null,
    cover: (best.artworkUrl100 || '').replace('100x100', '600x600') || null
  };
}

// ===== Jeu =====
function startGame() {
  score = 0; found = 0; played = 0;
  gameRemaining = GAME_DURATION;
  $('score').textContent = '0';
  queue = shuffle([...TRACKS]);
  $('start-screen').classList.add('hidden');
  $('end-screen').classList.add('hidden');
  $('game-screen').classList.remove('hidden');
  gameTimer = setInterval(tickGame, 1000);
  nextTrack();
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function nextTrack() {
  clearInterval(trackTimer);
  player.pause();
  if (queue.length === 0) { endGame('Plus de morceaux !'); return; }
  current = queue.shift();
  played++;
  titleFound = false; artistFound = false;
  $('answer').value = '';
  $('feedback').textContent = 'Chargement...';
  $('cover').src = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="280"><rect width="280" height="280" fill="#1f1f1f"/></svg>'
  );
  trackRemaining = TRACK_DURATION;
  $('track-timer').textContent = trackRemaining;
  $('answer').focus();

  audioInfo = await fetchAudioInfo(current);
  if (audioInfo.cover) $('cover').src = audioInfo.cover;
  $('feedback').textContent = '';
  if (audioInfo.preview) {
    player.src = audioInfo.preview;
    player.play().catch(() => {});
  } else {
    $('feedback').textContent = '(extrait audio indisponible pour ce morceau)';
  }

  trackTimer = setInterval(tickTrack, 1000);
}

function tickTrack() {
  trackRemaining--;
  $('track-timer').textContent = Math.max(trackRemaining, 0);
  if (trackRemaining <= 0) nextTrack();
}

function tickGame() {
  gameRemaining--;
  const m = Math.floor(Math.max(gameRemaining, 0) / 60);
  const s = Math.max(gameRemaining, 0) % 60;
  $('game-timer').textContent = `${m}:${String(s).padStart(2, '0')}`;
  if (gameRemaining <= 0) endGame('Temps écoulé !');
}

function validate() {
  if (!current) return;
  const answer = $('answer').value;
  if (!answer.trim()) return;

  let gained = 0;
  if (!titleFound && matches(answer, targetsFor(current, 'title'))) {
    titleFound = true; gained += 1;
  }
  if (!artistFound && matches(answer, targetsFor(current, 'artist'))) {
    artistFound = true; gained += 1;
  }
  if (gained > 0) {
    score += gained;
    found++;
    $('score').textContent = score;
    $('feedback').textContent = `✅ +${gained} point${gained > 1 ? 's' : ''} !`;
    // Les deux trouvés = 3 points (bonus)
    if (titleFound && artistFound) {
      score += 1; // 1+1+1 = 3 au total
      $('score').textContent = score;
      $('feedback').textContent = '✅✅ Titre ET artiste : +3 points !';
      setTimeout(nextTrack, 900);
      return;
    }
    $('answer').value = '';
    $('answer').focus();
  } else {
    $('feedback').textContent = '❌ Essaie encore ou passe au suivant.';
  }
}

function endGame(reason) {
  clearInterval(gameTimer);
  clearInterval(trackTimer);
  player.pause();
  $('game-screen').classList.add('hidden');
  $('end-screen').classList.remove('hidden');
  $('final-score').textContent = score;
  $('found-count').textContent = found;
  $('played-count').textContent = played;
}

// ===== Événements =====
$('start-btn').addEventListener('click', startGame);
$('restart-btn').addEventListener('click', startGame);
$('submit-btn').addEventListener('click', validate);
$('skip-btn').addEventListener('click', nextTrack);
$('answer').addEventListener('keydown', e => {
  if (e.key === 'Enter') validate();
});
$('cover').addEventListener('click', () => player.play().catch(() => {}));
