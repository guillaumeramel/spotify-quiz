/**
 * Extracteur de playlist Spotify -> tracks.json
 */
const fs = require('fs');

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID || '45ee2dbffcba4c0b8a1bb60c177720bf';
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET || '912c2bf046fe46be962824f931c9ba43';
const PLAYLIST_ID = '4olcVLUJKiR1Obbol7rEyX';

async function getToken() {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64')
    },
    body: 'grant_type=client_credentials'
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error('Auth échouée (HTTP ' + res.status + ') : ' + JSON.stringify(data));
  }
  return data.access_token;
}

async function fetchAllTracks(token) {
  const tracks = [];
  let url = `https://api.spotify.com/v1/playlists/${PLAYLIST_ID}/tracks?limit=100`;
  while (url) {
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    const text = await res.text();
    if (!res.ok) throw new Error('API Spotify (HTTP ' + res.status + ') : ' + text.slice(0, 500));
    const data = JSON.parse(text);
    for (const item of data.items || []) {
      const t = item.track;
      if (t && t.name) {
        tracks.push({ title: t.name, artist: t.artists.map(a => a.name).join(', ') });
      }
    }
    url = data.next;
  }
  return tracks;
}

(async () => {
  const token = await getToken();
  console.log('Token OK');
  const tracks = await fetchAllTracks(token);
  console.log('Morceaux récupérés : ' + tracks.length);
  if (tracks.length === 0) throw new Error('Aucun morceau récupéré');
  fs.writeFileSync(
    'tracks.json',
    JSON.stringify(
      {
        playlist: `https://open.spotify.com/playlist/${PLAYLIST_ID}`,
        name: '💫 1000 🤯',
        tracks
      },
      null,
      2
    )
  );
  console.log(`✅ ${tracks.length} morceaux écrits dans tracks.json`);
})();
