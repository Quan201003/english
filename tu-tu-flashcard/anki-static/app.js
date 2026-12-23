const state = {
  data: [], collection: 'anki', book: 'all', query: '', unit: null,
  words: [], index: 0, flipped: false, starredOnly: false,
  direction: 'en-vi', mode: 'learn', practiceType: 'essay', topikType: 'all'
};

const STAR_KEY = 'tutu-static-stars';
const LAST_LESSON_KEY = 'tutu-static-last-lesson';
const LESSON_PROGRESS_KEY = 'tutu-static-lesson-progress';
const BROWSER_PROFILE_ID = 'browser';
const currentUser = { uid: BROWSER_PROFILE_ID };
let stars = new Set();
let lastLessonId = '';
let lessonProgress = {};
const $ = (selector) => document.querySelector(selector);
const audioPlayer = new Audio();
audioPlayer.preload = 'none';
const shuffle = (items) => [...items].sort(() => Math.random() - 0.5);
const isTopik = () => state.collection === 'topik';
const displayWord = (word) => state.collection === 'examples' || isTopik()
  ? word.english
  : `${word.english}${word.partOfSpeech ? ` (${word.partOfSpeech})` : ''}`;
const collectionData = (collection = state.collection) => collection === 'topik'
  ? (window.TOPIK_DATA || [])
  : (window.VOCABULARY_DATA || []);
const normalized = (value) => value.trim().toLocaleLowerCase('vi').replace(/[.,!?;:()]/g, '').replace(/\s+/g, ' ');
const answerNormalized = (value) => normalized(value)
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const answerTokens = (value) => new Set(answerNormalized(value).split(' ').filter(Boolean));
const isAnswerCorrect = (input, expected) => {
  const answer = answerNormalized(input);
  if (!answer) return false;
  const variants = String(expected).split(/[;,/|]/).map(answerNormalized).filter(Boolean);
  return variants.some((variant) => {
    if (answer === variant || answer.includes(variant) || variant.includes(answer)) return true;
    const inputTokens = answerTokens(answer);
    const variantTokens = answerTokens(variant);
    const overlap = [...inputTokens].filter((token) => variantTokens.has(token)).length;
    return inputTokens.size >= 2 && overlap / Math.min(inputTokens.size, variantTokens.size) >= 0.6;
  });
};
const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const plusMeaning = (value, english) => english.toLowerCase() === 'mean'
  ? 'có nghĩa là; có ý định; trung bình; keo kiệt'
  : value.replaceAll('t rả', 'trả').replaceAll('kẻo bạo ngược', 'kẻ bạo ngược')
    .replaceAll('chân biếm', 'châm biếm').replace(/\s*[,/]\s*/g, '; ')
    .replace(/\s*;\s*/g, '; ').trim();
const storageKey = (key) => `${key}:${currentUser.uid}`;
const loadLocalProgress = () => {
  try { stars = new Set(JSON.parse(localStorage.getItem(storageKey(STAR_KEY)) || '[]').map(String)); } catch { stars = new Set(); }
  try { lessonProgress = JSON.parse(localStorage.getItem(storageKey(LESSON_PROGRESS_KEY)) || '{}') || {}; } catch { lessonProgress = {}; }
  lastLessonId = localStorage.getItem(storageKey(LAST_LESSON_KEY)) || '';
};
const saveProgress = () => {
  const progress = { stars: [...stars], lastLessonId };
  progress.lessonProgress = lessonProgress;
  localStorage.setItem(storageKey(STAR_KEY), JSON.stringify(progress.stars));
  localStorage.setItem(storageKey(LAST_LESSON_KEY), lastLessonId);
  localStorage.setItem(storageKey(LESSON_PROGRESS_KEY), JSON.stringify(lessonProgress));
};
const saveStars = saveProgress;
const saveLastLesson = (id) => { lastLessonId = id; saveProgress(); };
const sourceId = (word) => word.lessonId || state.unit?.id || '';

function loadBrowserProgress() {
  loadLocalProgress();
  renderHome();
}

function filteredUnits() {
  const query = state.query.toLocaleLowerCase('vi');
  return state.data.filter((item) => item.number > 12
    && (state.book === 'all' || Math.floor((item.number - 13) / 30) + 1 === Number(state.book))
    && `${item.title} ${item.subtitle || ''} unit ${item.number} ${item.words.map((word) => `${word.english} ${word.vietnamese}`).join(' ')}`
      .toLocaleLowerCase('vi').includes(query));
}

function renderFilters() {
  const books = ['all', 1, 2, 3, 4, 5, 6];
  $('#filters').innerHTML = books.map((book) =>
    `<button class="${state.book === String(book) ? 'active' : ''}" data-book="${book}">${book === 'all' ? 'Tất cả' : `Sách ${book}`}</button>`).join('');
}

function renderHome() {
  const plus = state.collection === 'plus';
  const examples = state.collection === 'examples';
  $('#eyebrow').textContent = examples ? 'ANKI · EXAMPLES' : (plus ? 'ANKI PLUS · TOEIC' : 'ANKI · FLASHCARD');
  $('#title').textContent = examples ? 'Học theo từng bài sách.' : (plus ? 'Học nghĩa sát ngữ cảnh.' : 'Học theo từng unit.');
  $('#description').textContent = plus
    ? 'Giữ nguyên bộ thẻ Anki, ưu tiên nghĩa tiếng Việt phù hợp với ngữ cảnh TOEIC.'
    : (examples ? 'Ôn từ vựng Anh – Việt theo đúng từng bài của 6 bộ sách Anki.' : 'Ôn 6 bộ sách Anki theo đúng thứ tự và nghe phát âm ngay trên trình duyệt.');
  const units = filteredUnits();
  $('#unitTitle').textContent = examples ? 'Anki · Danh sách bài' : (plus ? 'Anki Plus · Danh sách unit' : 'Anki · Danh sách unit');
  $('#unitCount').textContent = `${units.length} unit · ${stars.size} từ đã đánh dấu`;
  $('#unitGrid').innerHTML = units.map((item) => {
    const book = Math.floor((item.number - 13) / 30) + 1;
    const unit = (item.number - 13) % 30 + 1;
    const isCurrentLesson = item.id === lastLessonId;
    const cards = item.words.length;
    const lessonLabel = examples ? `SÁCH ${book} · BÀI ${unit}` : `SÁCH ${book} · UNIT ${unit}`;
    return `<article class="unit ${isCurrentLesson ? 'current-unit-card' : ''}"><div class="unit-meta"><span class="unit-label">${lessonLabel}</span>${isCurrentLesson ? '<span class="current-unit">ĐANG HỌC</span>' : ''}</div><h3>${escapeHtml(item.title)}</h3><p>${cards} từ · ${plus ? 'nghĩa TOEIC' : 'flashcard'}</p><button data-unit="${escapeHtml(item.id)}">${isCurrentLesson ? 'Tiếp tục học →' : 'Bắt đầu học →'}</button></article>`;
  }).join('') || '<p>Không tìm thấy unit phù hợp.</p>';
}

function prepareWords(units) {
  return units.flatMap((unit) => unit.words.map((word) => ({
    ...word,
    id: `${unit.id}-${word.position}`,
    lessonId: unit.id,
    lessonTitle: unit.title,
    english: word.english,
    vietnamese: state.collection === 'plus' ? plusMeaning(word.vietnamese, word.english) : word.vietnamese,
    audioUrl: `audio/${unit.id}/${word.position}.mp3`
  })));
}

function openUnit(id) {
  state.unit = state.data.find((item) => item.id === id);
  state.words = prepareWords([state.unit]);
  state.index = Math.min(Number(lessonProgress[state.unit.id] || 0), state.words.length - 1);
  state.flipped = false; state.starredOnly = false; state.mode = 'learn';
  saveLastLesson(state.unit.id);
  showStudy(`${state.collection === 'plus' ? 'ANKI PLUS' : 'ANKI'} · ĐANG HỌC`, state.unit.title);
}

function openStarred() {
  const words = prepareWords(state.collection === 'examples' ? filteredUnits() : state.data.filter((unit) => unit.number > 12)).filter((word) => stars.has(word.id));
  if (!words.length) { showMessage('Bạn chưa đánh dấu từ nào.'); return; }
  state.unit = { title: 'Từ đã đánh dấu', id: 'starred' };
  state.words = words; state.index = 0; state.flipped = false; state.starredOnly = false; state.mode = 'learn';
  showStudy(`${state.collection === 'plus' ? 'ANKI PLUS' : 'ANKI'} · ÔN TẬP`, 'Từ đã đánh dấu');
}

function updateLessonNavigation() {
  const navigation = $('#lessonNav');
  const isRegularLesson = state.unit && state.unit.id !== 'starred';
  navigation.classList.toggle('hidden', !isRegularLesson);
  if (!isRegularLesson) return;

  const units = filteredUnits();
  const currentIndex = units.findIndex((unit) => unit.id === state.unit.id);
  const hasPrevious = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < units.length - 1;
  $('#prevLesson').disabled = !hasPrevious;
  $('#nextLesson').disabled = !hasNext;
  $('#lessonPosition').textContent = currentIndex >= 0 ? `Bài ${currentIndex + 1} / ${units.length}` : '';
}

function navigateLesson(delta) {
  const units = filteredUnits();
  const currentIndex = units.findIndex((unit) => unit.id === state.unit?.id);
  if (currentIndex < 0) return;
  const nextUnit = units[currentIndex + delta];
  if (nextUnit) openUnit(nextUnit.id);
}

function showStudy(label, title) {
  $('#homeView').classList.add('hidden'); $('#studyView').classList.remove('hidden');
  $('#studyLabel').textContent = label; $('#studyTitle').textContent = title; updateLessonNavigation(); renderCard();
}

function activeWords() { return state.starredOnly ? state.words.filter((word) => stars.has(word.id)) : state.words; }
function currentWord() { return activeWords()[state.index]; }

function renderCard() {
  $('#studyView').classList.toggle('practice-mode', state.mode === 'practice');
  const words = activeWords(); const word = currentWord();
  if (!word) {
    $('#front').innerHTML = '<h2>Chưa có từ được đánh dấu</h2><p class="hint">Tắt bộ lọc để xem toàn bộ unit.</p>';
    $('#backFace').innerHTML = ''; $('#counter').textContent = '0 / 0'; $('#progress').style.width = '0%'; return;
  }
  if (state.collection === 'examples') {
    renderExampleCard(word);
    renderPractice(word);
    return;
  }
  const englishSide = state.direction === 'en-vi';
  const prompt = state.direction === 'en-vi' ? displayWord(word) : word.vietnamese;
  const answer = state.direction === 'en-vi' ? word.vietnamese : displayWord(word);
  $('#card').classList.toggle('flipped', state.flipped);
  $('#front').innerHTML = `<button class="star ${stars.has(word.id) ? 'saved' : ''}" data-star="${escapeHtml(word.id)}" type="button" aria-label="Đánh dấu từ">★</button><p class="card-label">${englishSide ? 'TIẾNG ANH' : 'TIẾNG VIỆT'}</p><h2>${escapeHtml(prompt)}</h2>${englishSide ? `<p class="ipa">${escapeHtml(word.ipa || 'Chưa có phiên âm')}</p><p class="approx">${escapeHtml(word.nearReading || '')}</p>${renderAudioButton(word)}` : ''}<p class="hint">Nhấn thẻ để xem nghĩa</p>`;
  $('#backFace').innerHTML = `<p class="card-label">${englishSide ? 'TIẾNG VIỆT' : 'TIẾNG ANH'}</p><h2>${escapeHtml(answer)}</h2>${!englishSide ? renderAudioButton(word) : ''}${word.example ? `<p class="example">${escapeHtml(word.example)}</p>` : ''}<p class="hint">Nhấn thẻ để quay lại</p>`;
  $('#counter').textContent = `${state.index + 1} / ${words.length}`; $('#progress').style.width = `${(state.index + 1) / words.length * 100}%`;
  renderPractice(word);
}

function renderExampleCard(word) {
  const englishSide = state.direction === 'en-vi';
  const prompt = englishSide ? word.english : word.vietnamese;
  const answer = englishSide ? word.vietnamese : word.english;
  $('#card').classList.toggle('flipped', state.flipped);
  $('#front').innerHTML = `<button class="star ${stars.has(word.id) ? 'saved' : ''}" data-star="${escapeHtml(word.id)}" type="button" aria-label="Đánh dấu từ">★</button><p class="card-label">${englishSide ? 'TỪ VỰNG TRONG BÀI' : 'BẢN DỊCH'}</p><h2>${escapeHtml(prompt)}</h2><p class="hint">Nhấn thẻ để xem bản dịch</p>`;
  $('#backFace').innerHTML = `<p class="card-label">${englishSide ? 'BẢN DỊCH' : 'TỪ VỰNG TRONG BÀI'}</p><h2>${escapeHtml(answer)}</h2>${word.example ? `<p class="example">${escapeHtml(word.example)}</p>` : ''}<p class="hint">Nhấn thẻ để quay lại</p>`;
  $('#counter').textContent = `${state.index + 1} / ${activeWords().length}`;
  $('#progress').style.width = `${(state.index + 1) / activeWords().length * 100}%`;
}

function move(delta) {
  const words = activeWords(); if (!words.length) return;
  state.index = (state.index + delta + words.length) % words.length; state.flipped = false;
  if (state.unit?.id !== 'starred') { lessonProgress[state.unit.id] = state.index; saveProgress(); }
  renderCard();
}
function toggleStar(id) {
  stars.has(id) ? stars.delete(id) : stars.add(id); saveStars(); renderCard();
}
function renderAudioButton(word) {
  return `<button class="speak" data-audio="${escapeHtml(word.id)}" type="button" aria-label="Nghe phát âm ${escapeHtml(word.english)}">🔊 Nghe phát âm</button>`;
}
function playAudio(word) {
  if (!word?.audioUrl) { showMessage('Không tìm thấy đường dẫn audio cho thẻ này.'); return; }
  audioPlayer.pause();
  audioPlayer.dataset.path = word.audioUrl;
  audioPlayer.src = word.audioUrl;
  const playback = audioPlayer.play();
  if (playback) playback.catch(() => showMessage('Không phát được audio. Hãy mở trang bằng Live Server hoặc HTTP server.'));
}
audioPlayer.addEventListener('error', () => {
  if (audioPlayer.dataset.path) showMessage(`Thiếu hoặc không mở được file audio: ${audioPlayer.dataset.path}`);
});

function renderPractice(word) {
  const panel = $('#practicePanel');
  if (state.mode !== 'practice') { panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden'); const prompt = state.direction === 'en-vi' ? displayWord(word) : word.vietnamese;
  if (state.practiceType === 'multiple') {
    const options = shuffle([word, ...shuffle(state.words.filter((item) => item.id !== word.id)).slice(0, 3)]);
    panel.innerHTML = `<h3>Chọn đáp án đúng</h3><p><strong>${escapeHtml(prompt)}</strong></p><div class="choices">${options.map((item, index) => `<button data-choice="${escapeHtml(item.id)}" type="button">${String.fromCharCode(65 + index)}. ${escapeHtml(state.direction === 'en-vi' ? item.vietnamese : displayWord(item))}</button>`).join('')}</div><p id="feedback"></p>`;
  } else {
    panel.innerHTML = `<h3>Dịch từ này</h3><p><strong>${escapeHtml(prompt)}</strong></p><form class="practice-form"><input autofocus placeholder="Nhập đáp án..."><button>Kiểm tra</button></form><p id="feedback"></p>`;
  }
}

// TOPIK collection overrides: the original Anki views remain unchanged.
function filteredUnits() {
  const query = state.query.toLocaleLowerCase('vi');
  if (isTopik()) {
    return state.data.filter((item) => (state.topikType === 'all' || item.kind === state.topikType)
      && `${item.title} ${item.subtitle || ''} ${item.words.map((word) => `${word.english} ${word.vietnamese}`).join(' ')}`
        .toLocaleLowerCase('vi').includes(query));
  }
  return state.data.filter((item) => item.number > 12
    && (state.book === 'all' || Math.floor((item.number - 13) / 30) + 1 === Number(state.book))
    && `${item.title} ${item.subtitle || ''} unit ${item.number} ${item.words.map((word) => `${word.english} ${word.vietnamese}`).join(' ')}`
      .toLocaleLowerCase('vi').includes(query));
}

function renderFilters() {
  if (isTopik()) {
    const filters = [['all', 'Tất cả'], ['reading', 'Đọc'], ['listening', 'Nghe']];
    $('#filters').innerHTML = filters.map(([value, label]) =>
      `<button class="${state.topikType === value ? 'active' : ''}" data-topik-type="${value}">${label}</button>`).join('');
    return;
  }
  const books = ['all', 1, 2, 3, 4, 5, 6];
  $('#filters').innerHTML = books.map((book) =>
    `<button class="${state.book === String(book) ? 'active' : ''}" data-book="${book}">${book === 'all' ? 'Tất cả' : `Sách ${book}`}</button>`).join('');
}

function renderHome() {
  const plus = state.collection === 'plus';
  const examples = state.collection === 'examples';
  const topik = isTopik();
  $('#eyebrow').textContent = topik ? 'TOPIK · FLASHCARD' : (examples ? 'ANKI · VÍ DỤ' : (plus ? 'ANKI PLUS · TOEIC' : 'ANKI · FLASHCARD'));
  $('#title').textContent = topik ? 'Học theo từng đề TOPIK.' : (examples ? 'Học theo từng bài sách.' : (plus ? 'Học nghĩa sát ngữ cảnh.' : 'Học theo từng unit.'));
  $('#description').textContent = topik
    ? 'Ôn từ vựng tiếng Hàn theo từng đề đọc và nghe trong tài liệu TOPIK.'
    : (plus ? 'Giữ nguyên bộ thẻ Anki, ưu tiên nghĩa tiếng Việt phù hợp với ngữ cảnh TOEIC.'
      : (examples ? 'Ôn từ vựng Anh – Việt theo đúng từng bài của 6 bộ sách Anki.' : 'Ôn 6 bộ sách Anki theo đúng thứ tự và nghe phát âm ngay trên trình duyệt.'));
  const units = filteredUnits();
  $('#unitTitle').textContent = topik ? 'TOPIK · Danh sách unit' : (examples ? 'Anki · Danh sách bài' : (plus ? 'Anki Plus · Danh sách unit' : 'Anki · Danh sách unit'));
  $('#unitCount').textContent = `${units.length} unit · ${stars.size} từ đã đánh dấu`;
  $('#unitGrid').innerHTML = units.map((item) => {
    const book = Math.floor((item.number - 13) / 30) + 1;
    const unit = (item.number - 13) % 30 + 1;
    const isCurrentLesson = item.id === lastLessonId;
    const cards = item.words.length;
    const lessonLabel = topik ? `TOPIK · UNIT ${item.number}` : (examples ? `SÁCH ${book} · BÀI ${unit}` : `SÁCH ${book} · UNIT ${unit}`);
    const detail = topik ? (item.kind === 'reading' ? 'đọc' : 'nghe') : (plus ? 'nghĩa TOEIC' : 'flashcard');
    return `<article class="unit ${isCurrentLesson ? 'current-unit-card' : ''}"><div class="unit-meta"><span class="unit-label">${lessonLabel}</span>${isCurrentLesson ? '<span class="current-unit">ĐANG HỌC</span>' : ''}</div><h3>${escapeHtml(item.title)}</h3><p>${cards} từ · ${detail}</p><button data-unit="${escapeHtml(item.id)}">${isCurrentLesson ? 'Tiếp tục học →' : 'Bắt đầu học →'}</button></article>`;
  }).join('') || '<p>Không tìm thấy unit phù hợp.</p>';
}

function openUnit(id) {
  state.unit = state.data.find((item) => item.id === id);
  state.words = prepareWords([state.unit]);
  state.index = Math.min(Number(lessonProgress[state.unit.id] || 0), state.words.length - 1);
  state.flipped = false; state.starredOnly = false; state.mode = 'learn';
  saveLastLesson(state.unit.id);
  showStudy(`${isTopik() ? 'TOPIK' : (state.collection === 'plus' ? 'ANKI PLUS' : 'ANKI')} · ĐANG HỌC`, state.unit.title);
}

function openStarred() {
  const units = isTopik() || state.collection === 'examples'
    ? filteredUnits()
    : state.data.filter((unit) => unit.number > 12);
  const words = prepareWords(units).filter((word) => stars.has(word.id));
  if (!words.length) { showMessage('Bạn chưa đánh dấu từ nào.'); return; }
  state.unit = { title: 'Từ đã đánh dấu', id: 'starred' };
  state.words = words; state.index = 0; state.flipped = false; state.starredOnly = false; state.mode = 'learn';
  showStudy(`${isTopik() ? 'TOPIK' : (state.collection === 'plus' ? 'ANKI PLUS' : 'ANKI')} · ÔN TẬP`, 'Từ đã đánh dấu');
}

function updateLessonNavigation() {
  const navigation = $('#lessonNav');
  const isRegularLesson = state.unit && state.unit.id !== 'starred';
  navigation.classList.toggle('hidden', !isRegularLesson);
  if (!isRegularLesson) return;
  const units = filteredUnits();
  const currentIndex = units.findIndex((unit) => unit.id === state.unit.id);
  $('#prevLesson').disabled = currentIndex <= 0;
  $('#nextLesson').disabled = currentIndex < 0 || currentIndex >= units.length - 1;
  $('#lessonPosition').textContent = currentIndex >= 0 ? `${isTopik() ? 'Unit' : 'Bài'} ${currentIndex + 1} / ${units.length}` : '';
}

function prepareWords(units) {
  return units.flatMap((unit) => unit.words.map((word) => ({
    ...word,
    id: `${unit.id}-${word.position}`,
    lessonId: unit.id,
    lessonTitle: unit.title,
    english: word.english,
    vietnamese: state.collection === 'plus' ? plusMeaning(word.vietnamese, word.english) : word.vietnamese,
    audioUrl: isTopik() ? '' : `audio/${unit.id}/${word.position}.mp3`
  })));
}

function koreanSpeechText(value) {
  return String(value || '').match(/[가-힣]+/g)?.join(' ') || String(value || '');
}

function speakKorean(word) {
  const text = koreanSpeechText(word?.english);
  if (!text) return;
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    showMessage('Trình duyệt này không hỗ trợ phát âm tự động.');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ko-KR';
  utterance.rate = 0.82;
  utterance.pitch = 1;
  const koreanVoice = window.speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith('ko'));
  if (koreanVoice) utterance.voice = koreanVoice;
  window.speechSynthesis.speak(utterance);
}

function renderKoreanSpeechButton(word) {
  return `<button class="speak" data-korean-audio="${escapeHtml(word.id)}" type="button" aria-label="Nghe phát âm tiếng Hàn">🔊 Nghe phát âm</button>`;
}

function renderTopikCard() {
  const words = activeWords(); const word = currentWord();
  $('#direction').textContent = state.direction === 'en-vi' ? 'Hàn → Việt' : 'Việt → Hàn';
  if (!word) {
    $('#front').innerHTML = '<h2>Chưa có từ được đánh dấu</h2><p class="hint">Tắt bộ lọc để xem toàn bộ unit.</p>';
    $('#backFace').innerHTML = ''; $('#counter').textContent = '0 / 0'; $('#progress').style.width = '0%'; return;
  }
  const koreanSide = state.direction === 'en-vi';
  const prompt = koreanSide ? displayWord(word) : word.vietnamese;
  const answer = koreanSide ? word.vietnamese : displayWord(word);
  const pronunciation = word.nearReading
    ? `<p class="approx pronunciation"><span>Cách đọc:</span> ${escapeHtml(word.nearReading)}</p>`
    : '';
  const speechButton = renderKoreanSpeechButton(word);
  $('#card').classList.toggle('flipped', state.flipped);
  $('#front').innerHTML = `<button class="star ${stars.has(word.id) ? 'saved' : ''}" data-star="${escapeHtml(word.id)}" type="button" aria-label="Đánh dấu từ">★</button><p class="card-label">${koreanSide ? 'TIẾNG HÀN' : 'TIẾNG VIỆT'}</p><h2>${escapeHtml(prompt || 'Chưa có nghĩa')}</h2>${koreanSide ? pronunciation + speechButton : ''}<p class="hint">Nhấn thẻ để xem nghĩa</p>`;
  $('#backFace').innerHTML = `<p class="card-label">${koreanSide ? 'TIẾNG VIỆT' : 'TIẾNG HÀN'}</p><h2>${escapeHtml(answer || 'Chưa có nghĩa')}</h2>${!koreanSide ? pronunciation + speechButton : ''}<p class="hint">Nhấn thẻ để quay lại</p>`;
  $('#counter').textContent = `${state.index + 1} / ${words.length}`;
  $('#progress').style.width = `${(state.index + 1) / words.length * 100}%`;
  renderPractice(word);
}

function renderCard() {
  if (isTopik()) { $('#studyView').classList.toggle('practice-mode', state.mode === 'practice'); renderTopikCard(); return; }
  $('#studyView').classList.toggle('practice-mode', state.mode === 'practice');
  const words = activeWords(); const word = currentWord();
  if (!word) {
    $('#front').innerHTML = '<h2>Chưa có từ được đánh dấu</h2><p class="hint">Tắt bộ lọc để xem toàn bộ unit.</p>';
    $('#backFace').innerHTML = ''; $('#counter').textContent = '0 / 0'; $('#progress').style.width = '0%'; return;
  }
  if (state.collection === 'examples') { renderExampleCard(word); renderPractice(word); return; }
  const englishSide = state.direction === 'en-vi';
  const prompt = state.direction === 'en-vi' ? displayWord(word) : word.vietnamese;
  const answer = state.direction === 'en-vi' ? word.vietnamese : displayWord(word);
  $('#card').classList.toggle('flipped', state.flipped);
  $('#front').innerHTML = `<button class="star ${stars.has(word.id) ? 'saved' : ''}" data-star="${escapeHtml(word.id)}" type="button" aria-label="Đánh dấu từ">★</button><p class="card-label">${englishSide ? 'TIẾNG ANH' : 'TIẾNG VIỆT'}</p><h2>${escapeHtml(prompt)}</h2>${englishSide ? `<p class="ipa">${escapeHtml(word.ipa || 'Chưa có phiên âm')}</p><p class="approx">${escapeHtml(word.nearReading || '')}</p>${renderAudioButton(word)}` : ''}<p class="hint">Nhấn thẻ để xem nghĩa</p>`;
  $('#backFace').innerHTML = `<p class="card-label">${englishSide ? 'TIẾNG VIỆT' : 'TIẾNG ANH'}</p><h2>${escapeHtml(answer)}</h2>${!englishSide ? renderAudioButton(word) : ''}${word.example ? `<p class="example">${escapeHtml(word.example)}</p>` : ''}<p class="hint">Nhấn thẻ để quay lại</p>`;
  $('#counter').textContent = `${state.index + 1} / ${words.length}`; $('#progress').style.width = `${(state.index + 1) / words.length * 100}%`;
  renderPractice(word);
}

document.addEventListener('click', (event) => {
  let target = event.target.closest('[data-collection]');
  if (target) { state.collection = target.dataset.collection; state.data = collectionData(state.collection); state.book = 'all'; state.topikType = 'all'; document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab === target)); renderFilters(); renderHome(); return; }
  target = event.target.closest('[data-book]'); if (target) { state.book = target.dataset.book; renderFilters(); renderHome(); return; }
  target = event.target.closest('[data-topik-type]'); if (target) { state.topikType = target.dataset.topikType; renderFilters(); renderHome(); return; }
  target = event.target.closest('[data-unit]'); if (target) { openUnit(target.dataset.unit); return; }
  if (event.target.closest('#back')) { $('#studyView').classList.add('hidden'); $('#homeView').classList.remove('hidden'); return; }
  if (event.target.closest('#prevLesson')) { navigateLesson(-1); return; }
  if (event.target.closest('#nextLesson')) { navigateLesson(1); return; }
  target = event.target.closest('[data-korean-audio]'); if (target) { speakKorean(state.words.find((word) => word.id === target.dataset.koreanAudio)); return; }
  if (event.target.closest('#card') && !event.target.closest('[data-star],[data-audio],[data-korean-audio]')) {
    state.flipped = !state.flipped;
    $('#card').classList.toggle('flipped', state.flipped);
    if (isTopik()) speakKorean(currentWord()); else playAudio(currentWord());
    return;
  }
  target = event.target.closest('[data-star]'); if (target) { toggleStar(target.dataset.star); return; }
  target = event.target.closest('[data-audio]'); if (target) { playAudio(state.words.find((word) => word.id === target.dataset.audio)); return; }
  if (event.target.closest('#prev')) move(-1); if (event.target.closest('#next')) move(1);
  target = event.target.closest('#starFilter'); if (target) { state.starredOnly = !state.starredOnly; target.classList.toggle('active', state.starredOnly); state.index = 0; renderCard(); }
  if (event.target.closest('#direction')) { state.direction = state.direction === 'en-vi' ? 'vi-en' : 'en-vi'; event.target.textContent = isTopik() ? (state.direction === 'en-vi' ? 'Hàn → Việt' : 'Việt → Hàn') : (state.direction === 'en-vi' ? 'Anh → Việt' : 'Việt → Anh'); state.flipped = false; renderCard(); }
  if (event.target.closest('#practice')) { state.mode = state.mode === 'learn' ? 'practice' : 'learn'; event.target.textContent = state.mode === 'practice' ? 'Học thẻ' : 'Luyện tập'; renderCard(); }
  target = event.target.closest('[data-choice]'); if (target) { const correct = target.dataset.choice === currentWord().id; $('#feedback').textContent = correct ? 'Chính xác!' : 'Chưa đúng, hãy thử lại.'; $('#feedback').className = correct ? 'correct' : 'wrong'; if (correct) setTimeout(() => move(1), 550); }
  if (event.target.closest('#openStarred')) openStarred();
});

document.addEventListener('submit', (event) => {
  if (!event.target.matches('.practice-form')) return; event.preventDefault();
  const word = currentWord(); const expected = state.direction === 'en-vi' ? word.vietnamese : word.english;
  const correct = isAnswerCorrect(event.target.querySelector('input').value, expected);
  const feedback = $('#feedback'); feedback.textContent = correct ? 'Chính xác!' : 'Chưa đúng, hãy thử lại.'; feedback.className = correct ? 'correct' : 'wrong';
  if (correct) setTimeout(() => move(1), 550);
});

$('#search').addEventListener('input', (event) => { state.query = event.target.value; renderHome(); });
$('#practiceType').addEventListener('change', (event) => { state.practiceType = event.target.value; if (state.mode === 'practice') renderCard(); });
document.addEventListener('keydown', (event) => { if ($('#studyView').classList.contains('hidden') || event.target.matches('input')) return; if (event.key === 'ArrowLeft') move(-1); if (event.key === 'ArrowRight') move(1); if (event.key === 'ArrowDown') { event.preventDefault(); state.flipped = !state.flipped; $('#card').classList.toggle('flipped', state.flipped); if (isTopik()) speakKorean(currentWord()); else playAudio(currentWord()); } if (event.key === 'ArrowUp') { const word = currentWord(); if (word) toggleStar(word.id); } });
function showMessage(text) { const message = $('#message'); message.textContent = text; message.classList.remove('hidden'); setTimeout(() => message.classList.add('hidden'), 2200); }
Promise.resolve(window.VOCABULARY_DATA).then((data) => {
  state.data = data;
  loadBrowserProgress();
  renderFilters();
  renderHome();
}).catch(() => { $('#unitGrid').innerHTML = '<p>Không tải được dữ liệu từ vựng.</p>'; });
