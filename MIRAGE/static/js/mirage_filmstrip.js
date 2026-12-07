/* MIRAGE gallery v19: horizontally expanding sample strip and synchronized modality viewers.
 * Only selected videos load. No synthetic depth is shown for point-cloud-only assets.
 * Dasheng audio is delegated to the existing MIRAGE_DASHENG_V8 hook.
 */
(function () {
  'use strict';

  const VIDEO_ROOT = './static/videos/';
  const POSTER_ROOT = './static/images/sample_previews/';
  // MIRAGE_V22_DUST3R_DEPTH_ONLY
  const MODELS = {
    vggt: {
      name: 'VGGT / PAGE-4D',
      samples: [
        { index: 172, title: 'VGGT · Living Room', depthVideo: 'vggt_172_depth.mp4', pointCloudVideo: 'vggt_172.mp4', preview: 'vggt_172.jpg', sourceModel: 'vggt',
          caption: "A cozy living room with leather furniture, a fireplace, and decorative mirrors, creating a warm and inviting atmosphere.",
        },
        { index: 75, title: 'VGGT · Dining Area', depthVideo: 'vggt_075_depth.mp4', pointCloudVideo: 'vggt_075.mp4', preview: 'vggt_075.jpg', sourceModel: 'vggt',
          caption: "A cozy living room leads to a modern kitchen with white cabinets, black countertops, and stainless steel appliances.",
        },
        { index: 229, title: 'VGGT · Brick Kitchen', depthVideo: 'vggt_229_depth.mp4', pointCloudVideo: 'vggt_229.mp4', preview: 'vggt_229.jpg', sourceModel: 'vggt',
          caption: "A cozy home tour showcasing a brick fireplace, wooden floors, and a well-lit dining area with a chandelier.",
        },
        { index: 163, title: 'PAGE-4D · Forest Trail', depthVideo: 'page4d_163_depth.mp4?v=28', pointCloudVideo: 'page4d_163.mp4?v=28', preview: 'page4d_163.jpg', sourceModel: 'page4d',
          caption: "A serene forest path lined with bare trees, bathed in sunlight, inviting exploration and tranquility.",
        },
        { index: 89, title: 'PAGE-4D · Bright Kitchen', depthVideo: 'page4d_089_depth.mp4',
          pointCloudVideo: 'page4d_089_pc.mp4', preview: 'page4d_089_cropped.jpg', sourceModel: 'page4d',
          caption: "A modern kitchen with dark cabinets, light countertops, and a gas stove, featuring a clean and organized design.",
        }
      ]
    },
    
    dav2: {
      name: 'Depth Anything V2',
      samples: [
        { index: 178, title: 'Living Room', depthVideo: 'dav2_178.mp4', preview: 'dav2_178.png',
          caption: "A cozy attic room features a sectional sofa, a play kitchen, and a small tent, creating a fun and inviting space for children.",
        },
        { index: 320, title: 'Snowy House', depthVideo: 'dav2_320.mp4', preview: 'dav2_320.png',
          caption: "A snowy backyard with a two-story house, a deck, and trees under a partly cloudy sky.",
        },
        { index: 346, title: 'Modern Kitchen', depthVideo: 'dav2_346.mp4?v=35', preview: 'dav2_346.png',
          caption: "A modern kitchen with tiled floors, a dining table, and large sliding glass doors leading to an outdoor patio area.",
        },
        { index: 385, title: 'Autumn Garage', depthVideo: 'dav2_385.mp4?v=35', preview: 'dav2_385.png',
          caption: "A serene autumn scene with a wooden garage surrounded by fallen leaves and trees.",
        }
      ]
    },
    dust3r: { name: 'DUSt3R', samples: [
        { index: 143, title: 'Cozy Bedroom (Fixed)', depthVideo: 'DUST3R_143.mp4?v=22', preview: 'dust3r_143.png',
          caption: "A cozy bedroom with wooden floors, a bed with floral bedding, a dresser, and a ceiling fan.",
        },
        { index: 11, title: 'City Traffic (Fixed)', depthVideo: 'DUST3R_011.mp4?v=22', preview: 'dust3r_011.png',
          caption: "A bustling urban street scene with cars and traffic under an overpass, bathed in warm sunlight.",
        },
        { index: 152, title: 'Swimming Pool (Fixed)', depthVideo: 'DUST3R_152.mp4?v=22', preview: 'dust3r_152.png',
          caption: "A serene backyard with a swimming pool, patio furniture, and blooming trees, surrounded by brick houses.",
        },
        { index: 5, title: 'Dining Area (Fixed)', depthVideo: 'DUST3R_005.mp4?v=26', preview: 'dust3r_005.png',
          caption: "A cozy living room with a dining area featuring a wooden table and chairs, surrounded by warm decor and natural light.",
        }
      ] },
    dasheng: { name: 'Dasheng (Audio)', samples: [] }
  };


  // MIRAGE_V21_SAMPLE_ORDER: change display order, not any media paths.
  function promoteSample(model, id) {
    const items = MODELS[model]?.samples;
    if (!items) return;
    const i = items.findIndex(sample => sample.index === id);
    if (i >= 0) items.unshift(items.splice(i, 1)[0]);
  }
  promoteSample('vggt', 172);    // Living Room first


  function element(tag, classes, text) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  function init() {
    const root = document.getElementById('mirage-samples');
    const panel = document.getElementById('mirage-samples-panel');
    if (!root || !panel) return;
    const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
    if (!tabs.length) return;

    const gallery = element('div', 'mirage-filmstrip-gallery');
    const stage = element('div', 'mirage-filmstrip-stage');
    const viewer = element('div', 'mirage-viewer');
    viewer.setAttribute('aria-label', 'Generated visualizations');

    function makeVideoCard(kind, title) {
      const card = element('div', 'mirage-media-card');
      // Keep descriptive accessible names without visual headings above the videos.
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', title);
      const surface = element('div', 'mirage-media-surface');
      const video = element('video', 'mirage-media-video');
      video.controls = false;
      video.autoplay = false;
      video.loop = false; // Synchronize paired loops explicitly.
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-label', title + ' video');
      video.hidden = true;
      const loading = element('div', 'mirage-media-status mirage-media-loading');
      const spinner = element('span', 'mirage-filmstrip-spinner');
      spinner.setAttribute('aria-hidden', 'true');
      const loadingText = element('span', 'mirage-media-status-text', 'Loading visualization…');
      loading.append(spinner, loadingText);
      loading.hidden = true;
      const empty = element('div', 'mirage-media-status mirage-media-unavailable');
      const glyph = element('span', 'mirage-media-empty-glyph', '◇');
      glyph.setAttribute('aria-hidden', 'true');
      const emptyTitle = element('strong', '', 'Visualization not yet available');
      const emptyText = element('span', '', 'Video not included in the current gallery assets.');
      empty.append(glyph, emptyTitle, emptyText);
      empty.hidden = true;
      surface.append(video, loading, empty);
      card.append(surface);
      return { kind, card, video, loading, loadingText, empty, emptyTitle, emptyText, source: '', status: 'empty' };
    }

    const depth = makeVideoCard('depth', 'Depth map');
    const pointCloud = makeVideoCard('pc', 'Point cloud');
    viewer.append(depth.card, pointCloud.card);
    stage.append(viewer);

    const footer = element('div', 'mirage-filmstrip-footer');
    const currentName = element('span', 'mirage-filmstrip-current');
    const count = element('span', 'mirage-filmstrip-count');
    footer.append(currentName, count);

    const rail = element('div', 'mirage-filmstrip-rail');
    const left = element('button', 'mirage-filmstrip-scroll mirage-filmstrip-prev', '‹');
    left.type = 'button';
    left.setAttribute('aria-label', 'Scroll to previous samples');
    const strip = element('div', 'mirage-filmstrip-strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', 'Select a conditioning frame');
    const right = element('button', 'mirage-filmstrip-scroll mirage-filmstrip-next', '›');
    right.type = 'button';
    right.setAttribute('aria-label', 'Scroll to next samples');
    rail.append(left, strip, right);

    // Gallery order: sample strip -> conditioning prompt -> generated video(s).
    gallery.append(rail, footer, stage);
    panel.replaceChildren(gallery);

    let activeModel = null;
    let activeSample = -1;
    let activeCards = [];
    let selectionSerial = 0;
    let wantPlayback = false;
    let starting = false;
    let started = false;
    const lastSelection = Object.create(null);

    function renderSampleFooter(sample) {
      const label = element('span', 'mirage-filmstrip-prompt-label', 'CONDITIONING PROMPT');
      const caption = typeof sample.caption === 'string' ? sample.caption.trim() : '';
      const value = element('em', 'mirage-filmstrip-short-caption');
      value.textContent = caption
        ? '“' + caption.replace(/^[\s"“”]+|[\s"“”]+$/g, '') + '”'
        : 'Caption unavailable';
      currentName.replaceChildren(label, value);
    }

    function setCardState(card, state, message) {
      card.status = state;
      card.video.hidden = state === 'empty';
      card.loading.hidden = state !== 'loading';
      card.empty.hidden = state !== 'empty' && state !== 'error';
      if (message) {
        if (state === 'loading') card.loadingText.textContent = message;
        if (state === 'error') {
          card.emptyTitle.textContent = 'Video unavailable';
          card.emptyText.textContent = message;
        }
      }
      if (state === 'empty') {
        card.emptyTitle.textContent = 'Depth video not yet available';
        card.emptyText.textContent = 'This sample includes a point-cloud video, but not a depth render.';
      }
    }

    function pauseActive() {
      activeCards.forEach(c => c.video.pause());
      started = false;
      starting = false;
    }

    function releaseVideos() {
      wantPlayback = false;
      pauseActive();
      activeCards = [];
      for (const card of [depth, pointCloud]) {
        card.source = '';
        card.video.pause();
        card.video.removeAttribute('src');
        card.video.load();
        card.video.hidden = true;
        card.loading.hidden = true;
        card.empty.hidden = true;
      }
    }

    function alignClips() {
      if (activeCards.length !== 2) return;
      const master = activeCards[0].video;
      const slave = activeCards[1].video;
      if (master.readyState < 1 || slave.readyState < 1) return;
      if (Math.abs(master.currentTime - slave.currentTime) > .14 && !slave.seeking) {
        try { slave.currentTime = master.currentTime; } catch (_) { /* Not seekable yet. */ }
      }
    }

    function restartPairedLoop() {
      if (activeCards.length !== 2 || !wantPlayback) return;
      pauseActive();
      for (const c of activeCards) {
        try { c.video.currentTime = 0; } catch (_) { /* Seeking available after metadata. */ }
      }
      wantPlayback = true;
      tryStart();
    }

    function tryStart() {
      if (!wantPlayback || !activeCards.length || starting || started) return;
      if (activeCards.some(c => c.status === 'error' || c.video.readyState < 3)) return;
      starting = true;
      const serial = selectionSerial;
      alignClips();
      // Invoke play() on both immediately, not serially after awaiting the first one.
      const playAttempts = activeCards.map(c => {
        try { return Promise.resolve(c.video.play()); }
        catch (err) { return Promise.reject(err); }
      });
      Promise.all(playAttempts).then(() => {
        if (serial !== selectionSerial) return;
        starting = false;
        started = true;
      }).catch(() => {
        if (serial !== selectionSerial) return;
        starting = false;
        wantPlayback = false;
        pauseActive();
      });
    }

    function configureCard(card, filename) {
      card.video.pause();
      card.video.hidden = false;
      card.source = filename ? VIDEO_ROOT + filename : '';
      card.status = filename ? 'loading' : 'empty';
      if (!filename) {
        setCardState(card, 'empty');
        return;
      }
      setCardState(card, 'loading', 'Loading visualization…');
      card.video.loop = false;
      card.video.src = card.source;
      card.video.load();
      activeCards.push(card);
    }

    function videoReady(card) {
      if (!card.source || !activeCards.includes(card)) return;
      if (card.status !== 'ready') {
        setCardState(card, 'ready');
      }
      tryStart();
    }
    for (const card of [depth, pointCloud]) {
      card.video.addEventListener('canplay', () => videoReady(card));
      card.video.addEventListener('loadeddata', () => videoReady(card));
      card.video.addEventListener('playing', () => {
        if (card.source) setCardState(card, 'ready');
      });
      card.video.addEventListener('waiting', () => {
        if (!wantPlayback || !activeCards.includes(card)) return;
        setCardState(card, 'loading', 'Buffering visualization…');
        if (activeCards.length > 1) {
          activeCards.filter(c => c !== card).forEach(c => c.video.pause());
          started = false;
          starting = false;
        }
      });
      card.video.addEventListener('stalled', () => {
        if (wantPlayback && activeCards.includes(card)) setCardState(card, 'loading', 'Buffering visualization…');
      });
      card.video.addEventListener('progress', () => {
        if (card.status !== 'loading' || !card.video.duration || !Number.isFinite(card.video.duration)) return;
        const ranges = card.video.buffered;
        let buffered = 0;
        for (let i = 0; i < ranges.length; i++) buffered = Math.max(buffered, ranges.end(i));
        const pct = Math.min(99, Math.max(0, Math.floor(buffered / card.video.duration * 100)));
        card.loadingText.textContent = pct ? `Loading visualization… ${pct}%` : 'Loading visualization…';
      });
      card.video.addEventListener('error', () => {
        if (!card.source || !activeCards.includes(card)) return;
        setCardState(card, 'error', `Could not load static/videos/${card.source.split('/').pop()}`);
        wantPlayback = false;
        pauseActive();
      });
      card.video.addEventListener('timeupdate', () => {
        if (card === activeCards[0] && activeCards.length === 2) alignClips();
      });
      card.video.addEventListener('ended', () => {
        if (!wantPlayback || card !== activeCards[0]) return;
        if (activeCards.length === 2) restartPairedLoop();
        else {
          card.video.currentTime = 0;
          started = false;
          tryStart();
        }
      });
    }
    function syncStripButtons() {
      const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      left.disabled = max <= 2 || strip.scrollLeft <= 2;
      right.disabled = max <= 2 || strip.scrollLeft >= max - 2;
      rail.classList.toggle('has-overflow', max > 2);
    }
    function moveStrip(direction) {
      strip.scrollBy({ left: direction * strip.clientWidth * .75, behavior: 'smooth' });
    }
    left.addEventListener('click', () => moveStrip(-1));
    right.addEventListener('click', () => moveStrip(1));
    strip.addEventListener('scroll', syncStripButtons, { passive: true });
    window.addEventListener('resize', syncStripButtons);
    // A physical vertical mouse wheel scrolls the horizontal strip only while it can move;
    // at either end, normal page scrolling resumes.
    strip.addEventListener('wheel', (event) => {
      const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      if (max <= 1 || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const direction = Math.sign(event.deltaY);
      if ((direction > 0 && strip.scrollLeft >= max - 1) ||
          (direction < 0 && strip.scrollLeft <= 1)) return;
      if (event.cancelable) event.preventDefault();
      strip.scrollLeft += event.deltaY;
    }, { passive: false });

    function selectSample(index, shouldFocus) {
      const model = MODELS[activeModel];
      if (!model || index < 0 || index >= model.samples.length) return;
      const sample = model.samples[index];
      activeSample = index;
      lastSelection[activeModel] = index;
      selectionSerial++;
      releaseVideos();

      strip.querySelectorAll('.mirage-filmstrip-thumb').forEach((button, i) => {
        const selected = i === index;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', String(selected));
        button.tabIndex = selected ? 0 : -1;
        if (selected) {
          button.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
          if (shouldFocus) button.focus({ preventScroll: true });
        }
      });
      renderSampleFooter(sample);
      count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(model.samples.length).padStart(2, '0')}`;
      const onlyDepth = activeModel === 'dav2' || activeModel === 'dust3r';
      viewer.classList.toggle('is-depth-only', onlyDepth);
      depth.card.hidden = false;
      pointCloud.card.hidden = onlyDepth;
      configureCard(depth, sample.depthVideo);
      if (!onlyDepth) configureCard(pointCloud, sample.pointCloudVideo);
      wantPlayback = true;
      starting = false;
      started = false;
      tryStart();
      requestAnimationFrame(syncStripButtons);
    }

    function makeThumbnail(sample, index, modelKey) {
      const label = `${MODELS[modelKey].name}, ${sample.title || ('Clip ' + (sample.index ?? index + 1))}`;
      const button = element('button', 'mirage-filmstrip-thumb');
      button.type = 'button';
      button.setAttribute('aria-label', 'Play ' + label);
      button.setAttribute('aria-pressed', 'false');
      button.title = label;
      button.tabIndex = -1;
      const frame = element('span', 'mirage-filmstrip-thumb-frame');
      const placeholder = element('span', 'mirage-filmstrip-thumb-fallback', 'Conditioning frame');
      const img = element('img', 'mirage-filmstrip-thumb-img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = POSTER_ROOT + (sample.preview || '');
      img.addEventListener('load', () => img.classList.add('has-preview'));
      img.addEventListener('error', () => { img.hidden = true; });
      const bar = element('span', 'mirage-filmstrip-homebar');
      bar.setAttribute('aria-hidden', 'true');
      frame.append(placeholder, img, bar);
      const caption = element('span', 'mirage-filmstrip-thumb-caption', sample.title || ('Clip ' + (sample.index ?? index + 1)));
      button.append(frame, caption);
      button.addEventListener('click', () => selectSample(index, false));
      button.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const end = MODELS[activeModel].samples.length - 1;
        const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? end :
          forward ? Math.min(end, index + 1) : Math.max(0, index - 1);
        selectSample(next, true);
      });
      return button;
    }

    function selectModel(key, focusTab) {
      const model = MODELS[key];
      if (!model) return;
      activeModel = key;
      activeSample = -1;
      selectionSerial++;
      releaseVideos();
      if (key !== 'dasheng' && window.MIRAGE_DASHENG_V8) {
        window.MIRAGE_DASHENG_V8.stop();
        if (panel.firstElementChild !== gallery) panel.replaceChildren(gallery);
      }
      for (const tab of tabs) {
        const selected = tab.dataset.model === key;
        tab.classList.toggle('is-active', selected);
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        if (selected) {
          panel.setAttribute('aria-labelledby', tab.id);
          if (focusTab) tab.focus();
        }
      }
      const evidence = document.getElementById('mirage-vggt-evidence');
      if (evidence) evidence.hidden = key !== 'vggt';
      if (key === 'dasheng' && window.MIRAGE_DASHENG_V8) {
        panel.replaceChildren(window.MIRAGE_DASHENG_V8.create());
        return;
      }
      if (model.samples.length > 8) console.warn(`${model.name} has more than 8 samples; showing the first 8.`);
      model.samples = model.samples.slice(0, 8);
      strip.replaceChildren(...model.samples.map((item, i) => makeThumbnail(item, i, key)));
      strip.scrollLeft = 0;
      viewer.classList.toggle('is-depth-only', key === 'dav2' || key === 'dust3r');
      if (model.samples.length) {
        stage.classList.remove('is-empty');
        rail.hidden = false;
        selectSample(Math.min(lastSelection[key] ?? 0, model.samples.length - 1), false);
      } else {
        rail.hidden = true;
        stage.classList.add('is-empty');
        depth.card.hidden = false;
        pointCloud.card.hidden = true;
        setCardState(depth, 'empty');
        depth.emptyTitle.textContent = 'Samples coming soon';
        depth.emptyText.textContent = `${model.name} examples will be added here.`;
        currentName.textContent = model.name;
        count.textContent = '00 / 00';
      }
      requestAnimationFrame(syncStripButtons);
    }

    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => selectModel(tab.dataset.model, false));
      tab.addEventListener('keydown', event => {
        let next = null;
        if (event.key === 'ArrowRight') next = (i + 1) % tabs.length;
        if (event.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        if (next !== null) {
          event.preventDefault();
          selectModel(tabs[next].dataset.model, true);
        }
      });
    });

    selectModel('vggt', false);
    // All captions are embedded in sample definitions for fully offline viewing.

  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
// MIRAGE_FOREST_EXTRA_TRIM_20_20261116
