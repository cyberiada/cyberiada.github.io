/* MIRAGE Dasheng audio gallery v14: eight playable WAV samples.
   Keeps the public v8 hook name used by mirage_filmstrip.js. */
(function () {
  'use strict';

  const AUDIO_ROOT = './static/audio/';
  const sounds = [
    {
      emoji: '🔔', title: 'Church Bell',
      caption: 'A church bell rings several times.',
      file: '14_A_church_bell_rings_several_times__generated.wav'
    },
    {
      emoji: '🐕', title: 'Dog Whimpering',
      caption: 'A dog barks and whimpers.',
      file: '05_A_dog_barks_and_whimpers__generated.wav'
    },
    {
      emoji: '🚗', title: 'Vehicle Accelerating',
      caption: 'A vehicle accelerates squealing tires.',
      file: '12_A_vehicle_accelerates_squealing_tires__generated.wav'
    },
    {
      emoji: '⛈️', title: 'Distant Thunder',
      caption: 'Water splashing and wind blowing followed by distant roars of thunder.',
      file: '14_Water_splashing_and_wind_blowing_followed_by_distant_roars_of_thunder__generated.wav'
    },
    {
      emoji: '🦟', title: 'Buzzing Fly',
      caption: 'A fly buzzes around loudly as birds chirp.',
      file: '18_A_fly_buzzes_around_loudly_as_birds_chirp__generated.wav'
    },
    {
      emoji: '🐦', title: 'Fluttering Birds',
      caption: 'Birds fly and flutter around.',
      file: '26_Birds_fly_and_flutter_around__generated.wav'
    },
    {
      emoji: '🛠️', title: 'Tools & Speech',
      caption: 'A man speaks and uses tools.',
      file: '27_A_man_speaks_and_uses_tools__generated.wav'
    },
    {
      emoji: '⌨️', title: 'Keyboard Typing',
      caption: 'Typing on a computer keyboard.',
      file: '20_typing_on_a_computer_keyboard__generated.wav'
    }
  ];

  let activeAudio = null;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function stop() {
    if (!activeAudio) return;
    activeAudio.pause();
    activeAudio.removeAttribute('src');
    activeAudio.load();
    activeAudio = null;
  }

  function create() {
    stop();
    const root = el('div', 'mirage-audio-gallery');
    root.setAttribute('aria-label', 'Dasheng audio samples');

    const grid = el('div', 'mirage-audio-grid');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Choose an audio sample');

    const bar = el('div', 'mirage-audio-playbar');
    const caption = el('div', 'mirage-audio-caption');
    caption.append(el('span', 'mirage-audio-small-label', 'Conditioning prompt'));
    const captionText = el('p', 'mirage-audio-caption-text');
    caption.append(captionText);

    const right = el('div', 'mirage-audio-player-group');
    const audio = el('audio', 'mirage-audio-player');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.setAttribute('aria-label', 'Play selected Dasheng sound');
    right.append(audio);
    bar.append(caption, right);
    root.append(grid, bar);
    activeAudio = audio;

    const tiles = [];
    let selection = -1;

    function select(index, startPlayback) {
      if (index < 0 || index >= sounds.length) return;
      const sound = sounds[index];
      const changed = selection !== index;
      selection = index;

      tiles.forEach((tile, i) => {
        const selected = i === index;
        tile.classList.toggle('is-selected', selected);
        tile.setAttribute('aria-pressed', String(selected));
        tile.setAttribute('aria-label', sounds[i].title + (selected ? ', selected' : ''));
      });
      captionText.textContent = '“' + sound.caption + '”';
      audio.setAttribute('aria-label', 'Play ' + sound.title);

      // Switching stops the previous clip. Selecting a tile is also a
      // deliberate user gesture, so we can start playback on click.
      audio.pause();
      if (changed || !audio.getAttribute('src')) {
        audio.src = AUDIO_ROOT + sound.file;
        audio.load();
      } else {
        audio.currentTime = 0;
      }
      if (startPlayback) {
        const attempt = audio.play();
        if (attempt && typeof attempt.catch === 'function') {
          attempt.catch(() => { /* Native controls remain available. */ });
        }
      }
    }

    sounds.forEach((sound, i) => {
      const tile = el('button', 'mirage-audio-tile');
      tile.type = 'button';
      tile.title = sound.caption;
      tile.setAttribute('aria-pressed', 'false');
      const emoji = el('span', 'mirage-audio-emoji', sound.emoji);
      emoji.setAttribute('aria-hidden', 'true');
      tile.append(emoji, el('span', 'mirage-audio-tile-title', sound.title));
      tile.addEventListener('click', () => select(i, true));
      grid.append(tile);
      tiles.push(tile);
    });

    select(0, false); // Show the bell by default, but don't autoplay on tab open.
    return root;
  }

  // Public interface used by mirage_filmstrip.js when switching model tabs.
  window.MIRAGE_DASHENG_V8 = { create, stop };
})();
