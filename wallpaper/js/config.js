// Sabit ayarlar: renkler, boyutlar, emojiler, temalar, simgeler.

export const HELPER = 'http://127.0.0.1:51777';
export const HELPER_MIN_VERSION = 4;          // tahtalar, yedek ve dışa aktarma için gereken sürüm
export const APP_VERSION = '4.2.0';

export const PALETTES = {
  dark: {
    pen:   ['#4a7dff', '#ff5563', '#33d38a', '#b484ff', '#ffa94d', '#f2f2f2'],
    chalk: ['#f5f2ea', '#ffe873', '#ffa3c0', '#93d6ff', '#a6ec9f', '#ffbd78'],
    arrow: ['#f5f2ea', '#ffe873', '#ffa3c0', '#93d6ff', '#a6ec9f', '#ffbd78'],
    marker:['#ffe14d', '#8cff6b', '#ff7ad9', '#66d9ff', '#ffa64d']
  },
  light: {
    pen:   ['#1f4fd8', '#d62839', '#1f8a4c', '#6a2cbf', '#e07000', '#222222'],
    chalk: ['#3a3a3a', '#c0392b', '#1e6fd9', '#2e8b57', '#d68910', '#8e44ad'],
    arrow: ['#2b2b2b', '#c0392b', '#1e6fd9', '#2e8b57', '#d68910', '#8e44ad'],
    marker:['#ffd400', '#5ee86a', '#ff5fcf', '#38c6ff', '#ff9a2e']
  }
};
export const NOTE_COLORS   = ['#fff27a', '#ffb6ca', '#a9dcff', '#bdf3a6', '#ffd18c', '#d9c8ff'];
export const FOLDER_COLORS = ['#e9c46a', '#7fb3e6', '#8fd19e', '#f08a7e', '#b9a3e3', '#b8b8b8'];

export const PEN_SIZES     = [1.5, 2.5, 4, 6.5, 10];
export const CHALK_SIZES   = [4, 8, 14, 22, 34];
export const ERASER_SIZES  = [14, 28, 50, 84];
export const MARKER_SIZES  = [12, 20, 30];
export const SHAPE_PEN_SIZES   = [2.5, 4, 6.5, 10];
export const SHAPE_CHALK_SIZES = [6, 10, 16, 24];
export const MARKER_ALPHA  = {dark: 0.38, light: 0.5};
export const IDLE_OPTIONS  = [15, 45, 120, 0];   // saniye; 0 = kapalı
export const ARROW_WIDTHS  = [2, 3.5, 5.5];
export const NOTE_SIZES    = {s: 160, m: 210, l: 270};
export const STICKER_SIZES = {s: 46, m: 70, l: 106};
export const FOLDER_SIZES  = {s: 64, m: 88, l: 116};

export const LONG_PRESS_MS = 550;
export const DRAG_SLOP_PX  = 7;      // ekran pikseli: bu kadar oynamadan sürükleme başlamaz
export const MAGNET_PX     = 34;     // ekran pikseli: okun ucu bu kadar yakındaki öğeye yapışır

export const LIMITS = {
  items: 600, arrows: 800, textLen: 4000, titleLen: 120, nameLen: 80,
  worldPx: 16e6,                      // mürekkep tuvali en fazla 16 milyon piksel (~64 MB); çift 1080p ekran ~4-9 milyon
  undoBytes: 64 * 1024 * 1024,       // geri al geçmişi en fazla 64 MB
  undoSteps: 150,
  boards: 10, boardName: 30,
  listItems: 50, listText: 300
};

// Görünen adlar Türkçe kaynak metindir; ekranda T() ile çevrilir
export const TOOL_NAMES = {
  pen: 'Tükenmez kalem', chalk: 'Tebeşir', marker: 'Fosforlu kalem', eraser: 'Silgi',
  shape: 'Şekil', note: 'Yapışkan not', emoji: 'Emoji', arrow: 'Ok', settings: 'Ayarlar', boards: 'Tahtalar',
  select: 'Kement (seç ve taşı)', add: 'Ekle', search: 'Ara', help: 'Yardım'
};
export const DRAW_TOOLS = ['pen', 'chalk', 'marker', 'eraser', 'shape'];
// Tahtaya bir şey koymayan, yalnız menüde panel açan "araçlar"
export const MENU_TOOLS = ['settings','boards','search','add','help'];

// En sık kullanılanlar listesi boşken gösterilenler
export const EMOJI_DEFAULT = ['😀', '😂', '😍', '🥳', '😎', '🤔', '👍', '🙏', '❤️', '🔥', '⭐', '✅'];
export const EMOJI_CATEGORIES = [
  ['😀', 'Yüzler', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😜 🤪 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🤢 🥵 🥶 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😲 😳 🥺 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 👽 🤖'],
  ['👋', 'İnsanlar', '👋 🤚 ✋ 🖖 👌 🤌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 🧠 👀 👁️ 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🧑‍💻 🧑‍🎓 🧑‍🏫 🧑‍🍳 🧑‍🎨 🧑‍🚀 🦸 🧙 🏃 🚶 💃 🕺 🧘'],
  ['🐶', 'Doğa', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦉 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🐠 🐬 🐳 🦈 🌵 🌲 🌳 🌴 🌱 🌿 🍀 🍁 🍂 🌸 🌼 🌻 🌹 🌷 🌍 🌙 ⭐ 🌟 ✨ ⚡ 🔥 🌈 ☀️ ⛅ ☁️ 🌧️ ⛈️ ❄️ ☃️ 💧 🌊'],
  ['🍕', 'Yiyecek', '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🥦 🥕 🌽 🌶️ 🥔 🥐 🍞 🧀 🥚 🍳 🥞 🧇 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🥗 🍝 🍜 🍣 🍱 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍿 ☕ 🍵 🧃 🥤 🍺 🍷 🥂'],
  ['⚽', 'Etkinlik', '⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🥊 🥋 ⛳ 🎣 🎿 🛹 🚴 🏊 🏋️ 🤸 🏆 🥇 🥈 🥉 🏅 🎖️ 🎫 🎟️ 🎭 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🎲 ♟️ 🎯 🎳 🎮 🧩 🎉 🎊 🎈 🎁 🎀'],
  ['🚗', 'Seyahat', '🚗 🚕 🚙 🚌 🏎️ 🚓 🚑 🚒 🚐 🛻 🚚 🚜 🛵 🏍️ 🚲 🛴 🚨 🚆 🚇 🚊 ✈️ 🛫 🛬 🚀 🛸 🚁 ⛵ 🚤 🚢 ⚓ 🗺️ 🧭 🏔️ ⛰️ 🏕️ 🏖️ 🏝️ 🏠 🏡 🏢 🏫 🏥 🏦 🏨 🏰 🗼 🗽 🕌 ⛪ 🌉 🎡 🎢'],
  ['💡', 'Nesneler', '⌚ 📱 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💾 💿 📷 🎥 📺 📻 ⏰ ⏳ 🔋 🔌 💡 🔦 🕯️ 💸 💵 💳 💎 🔧 🔨 🛠️ ⚙️ 🧰 🔩 🧲 🔬 🔭 💊 🩹 🧪 🧹 🧺 🧻 🛒 🎒 👓 🕶️ 👔 👕 👖 🧣 🧤 👟 👑 💍 📦 📫 📬 ✉️ 📨 📝 📄 📃 📑 📊 📈 📉 📅 📆 🗓️ 📇 📋 📁 📂 🗂️ 📌 📍 📎 🖇️ 📏 📐 ✂️ 🖊️ ✏️ 🖍️ 🔍 🔒 🔓 🔑 🗝️'],
  ['❤️', 'Semboller', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 ✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ➗ ✖️ ❓ ❔ ❗ ❕ ‼️ ⁉️ 💯 🔟 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 🔺 🔻 🔸 🔹 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ 🔁 🔄 ⬆️ ⬇️ ⬅️ ➡️ ↗️ ↘️ ↙️ ↖️ ↔️ ↕️ 🆕 🆗 🆒 🆓 🔝 ⚠️ 🚫 ⛔ 💤 💬 💭 🗯️ ♻️ ⭕ 🔔 🔕 🎵 🎶']
].map(([icon, name, list]) => ({icon, name, list: list.split(' ')}));
export const ALL_EMOJIS = new Set(EMOJI_CATEGORIES.flatMap(c => c.list).concat(EMOJI_DEFAULT));

// Arka plan temaları. light: açık zemin (kalem renkleri ona göre değişir)
export const THEMES = [
  {id: 'chalk-black', name: 'Kara tahta',     light: false},
  {id: 'chalk-green', name: 'Yeşil tahta',    light: false},
  {id: 'grid-dark',   name: 'Koyu kareli',    light: false},
  {id: 'grid',        name: 'Kareli defter',  light: true},
  {id: 'lined',       name: 'Çizgili defter', light: true},
  {id: 'dots',        name: 'Noktalı defter', light: true},
  {id: 'cork',        name: 'Mantar pano',    light: true}
];

// Klasör simgesi: SVG yol verisi hem ekranda (SVG) hem kilit ekranı görüntüsünde (Path2D) kullanılır.
// Görünüm kutusu 0 0 100 80
export const FOLDER_PATHS = {
  back:  'M6 14 Q6 8 12 8 L36 8 Q40 8 43 12 L47 17 L88 17 Q94 17 94 23 L94 70 Q94 76 88 76 L12 76 Q6 76 6 70 Z',
  paper: 'M14 22 L84 22 L84 60 L14 60 Z',
  front: 'M4 30 Q4 25 10 25 L90 25 Q96 25 96 31 L93 70 Q92 76 86 76 L14 76 Q8 76 7 70 Z',
  shine: 'M12 33 L88 33'
};

export const ICONS = {
  pen:   '<svg viewBox="0 0 24 24"><path d="M4 20l1-4.2L15.8 5a2.2 2.2 0 0 1 3.1 3.1L8.2 19z"/><path d="M13.8 7l3.2 3.2"/><path d="M4 20l3-.8"/></svg>',
  chalk: '<svg viewBox="0 0 24 24"><rect x="9.2" y="1.8" width="5.6" height="18.5" rx="1.6" transform="rotate(40 12 11)"/><path d="M6.2 15.6l3.9 3.3"/><path d="M3.5 21.5h.01M6.5 21.8h.01M2.6 18.8h.01" stroke-width="2.2"/></svg>',
  eraser:'<svg viewBox="0 0 24 24"><path d="M20 20H9.5L4.6 15.1a2 2 0 0 1 0-2.8l8.1-8.1a2 2 0 0 1 2.8 0l4.3 4.3a2 2 0 0 1 0 2.8L13 18.1"/><path d="M8.4 8.6l7 7"/></svg>',
  note:  '<svg viewBox="0 0 24 24"><path d="M5 4h14v10.5L13.5 20H5z"/><path d="M13.5 20v-5.5H19"/><path d="M8.5 8.5h7M8.5 11.5h4"/></svg>',
  emoji: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M8.3 14.2c.9 1.4 2.2 2.1 3.7 2.1s2.8-.7 3.7-2.1"/><path d="M9.2 9.7h.01M14.8 9.7h.01" stroke-width="2.4"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M4 19C7 11 12 8 19 6"/><path d="M13.5 4.6L19.4 5.8l-1.9 5.6"/></svg>',
  settings:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  menu:  '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="7.5" r="2"/><circle cx="16.5" cy="7.5" r="2"/><circle cx="7.5" cy="16.5" r="2"/><circle cx="16.5" cy="16.5" r="2"/></svg>',
  undo:  '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  folder:'<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  open:  '<svg viewBox="0 0 24 24"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  swap:  '<svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>',
  edit:  '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  marker:'<svg viewBox="0 0 24 24"><path d="M9 15l-3.5 3.5H3l1-3 3.5-3.5"/><path d="M7.5 12L15 4.5a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8L12 16.5z"/><path d="M14 21h7" stroke-width="2.6" opacity=".55"/></svg>',
  shape: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="9" height="9" rx="1.2"/><circle cx="15.5" cy="15.5" r="5"/></svg>',
  rect:  '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1.5"/></svg>',
  ellipse:'<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="8.5" ry="6.5"/></svg>',
  line:  '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/></svg>',
  redo:  '<svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  eye:   '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff:'<svg viewBox="0 0 24 24"><path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.9 3.6M6.3 7.3C3.9 8.9 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>',
  pin:   '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg>',
  unpin: '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/><path d="M4 4l16 16"/></svg>',
  boards:'<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="13" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v11"/></svg>',
  plus:  '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  list:  '<svg viewBox="0 0 24 24"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5"/></svg>',
  text:  '<svg viewBox="0 0 24 24"><path d="M5 6h14M5 11h14M5 16h9"/></svg>',
  save:  '<svg viewBox="0 0 24 24"><path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>',
  restore:'<svg viewBox="0 0 24 24"><path d="M12 15V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>',
  bullets:'<svg viewBox="0 0 24 24"><path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="3"/></svg>',
  search:'<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>',
  select:'<svg viewBox="0 0 24 24"><path d="M12 4.5c4.6 0 8 2.3 8 5.2s-3.4 5.2-8 5.2c-1.3 0-2.6-.2-3.6-.5" stroke-dasharray="2.6 2.4"/><path d="M8.4 14.4C5.8 13.6 4 11.8 4 9.7 4 6.8 7.4 4.5 12 4.5" stroke-dasharray="2.6 2.4"/><path d="M8.4 14.4c-.8 1.6-.4 3.3.7 4.1 1.2.9 2.9.4 3.3-1.3"/></svg>',
  add:   '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  calendar:'<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/><path d="M10 15h4" stroke-width="2.4"/></svg>',
  frame: '<svg viewBox="0 0 24 24"><rect x="3.5" y="6" width="17" height="13.5" rx="3" stroke-dasharray="3 2.2"/><path d="M6 6V4.5h7V6"/></svg>',
  desktop:'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12.5" rx="1.8"/><path d="M9 20h6M12 16.5V20"/><path d="M6.5 7.5h2v2h-2zM6.5 11.5h2v2h-2z"/></svg>',
  shortcut:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.5 14.5c0-3 1.8-5 5-5h.5"/><path d="M12.8 7.4L15.5 9.5l-2.7 2.1"/></svg>',
  copy:  '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  fold:  '<svg viewBox="0 0 24 24"><path d="M6 10l6 6 6-6"/></svg>',
  unfold:'<svg viewBox="0 0 24 24"><path d="M6 14l6-6 6 6"/></svg>',
  help:  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.5"/><path d="M12 16.6h.01" stroke-width="2.4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
};
