// FunDesk WEB-OS — Help: a user guide inside the OS.
import { h, ico } from './ui.js';
import { OS } from './config.js';

const kbd = (...k) => h('span', null, k.map((x, i) => [i ? ' + ' : '', h('kbd', null, x)]));
const code = (t) => h('code', null, t);

function section(icon, title, body, open = false) {
  return h('details', { class: 'help-sec', open }, h('summary', null, ico(icon, 18), h('span', null, title), ico('chevrond', 16, 'chev')), h('div', { class: 'help-body' }, body));
}
const steps = (...items) => h('ol', null, items.map((i) => h('li', null, i)));
const list = (...items) => h('ul', null, items.map((i) => h('li', null, i)));

export function buildHelp(host) {
  const install = h('button', { class: 'btn primary', onclick: () => host.install() }, ico('plus', 16), 'Install an app');

  const sections = [
    section(
      'zap',
      'Quick start',
      [
        steps(
          'Get a ZIP of a website. Any static site works, for example GitHub’s green Code button → Download ZIP.',
          ['Drag the ZIP onto the desktop, or choose ', h('b', null, 'Install app'), '.'],
          'Check the name and icon, then press Install.',
          'Double-click the new icon on the desktop. The app opens in a window.'
        ),
        h('p', null, install),
      ],
      true
    ),
    section('store', 'The Store', [
      list(
        'Open Store from the desktop or start menu to browse apps. Every app is reviewed before it is listed.',
        'GitHub apps are installed into FunDesk WEB-OS. Web apps are shortcuts that open an online app in its own browser tab.',
        'Search, pick a category, or sort by downloads, rating or newest.',
        ['Press ', h('b', null, 'Get'), ' to add an app. Added apps show ', h('b', null, 'Open'), '.'],
        'Ratings and comments come from people with a FunDesk WEB-OS account. Sign in to leave your own.',
        'To suggest an app, create an account and choose Request an app. Send a GitHub repository or a website address. A repository with no index.html that runs online is listed as a web app.',
        'Pick security questions when you register: they let you reset a forgotten password.',
        ['You can also email ', h('a', { href: 'mailto:' + OS.email }, OS.email), ' to ask for a listing.']
      ),
      h('p', null, h('button', { class: 'btn', onclick: () => host.openSystem('store') }, ico('store', 16), 'Open Store')),
    ]),
    section('grid', 'Widgets', [
      list(
        ['Right-click the desktop and choose ', h('b', null, 'Add widget…'), ' (or use Settings → Desktop).'],
        'Pick a clock, calendar, sticky note, to-do list, weather, device info or quick launch. Drag a widget by its title to move it; the × removes it.',
        'Widgets keep their place and what you typed. On a phone, touch and drag the title.'
      ),
    ]),
    section('package', 'Library and updates', [
      list(
        [h('b', null, 'Store → My library'), ' lists every app you have installed.'],
        [h('b', null, 'Check for updates'), ' looks for newer versions of apps installed from GitHub. ', h('b', null, 'Update all'), ' installs them and keeps each app’s saved data.'],
        'Website shortcuts are always current. ZIP and folder apps are updated by installing the new file over the old one.'
      ),
    ]),
    section('message', 'Reviewers and messages', [
      list(
        'Get 5 of your requested apps approved in a row, then open your Store account page and choose Request reviewer access.',
        'Reviewers approve (which publishes the app) or reject requests from other people. Their own apps are always checked by someone else, and they cannot change or delete anything the admin added or decided.',
        ['Registered users can message the admin about a feature or a bug from ', h('b', null, 'About → Send feedback'), '. Replies appear in the Store, under Message the admin.']
      ),
      h('p', null, h('button', { class: 'btn', onclick: () => host.openSystem('store', { view: 'feedback' }) }, ico('message', 16), 'Message the admin')),
    ]),
    section('globe', 'Built-in apps and web shortcuts', [
      list(
        [h('b', null, 'Browser'), ': open websites inside a window, with bookmarks and a search box. Some sites refuse to be shown inside other pages, and FunDesk WEB-OS cannot change that. For those, use Open in its own window.'],
        [h('b', null, 'Media Player'), ': play music and video from your device. Drop files on it or press Open. Space plays or pauses, arrows seek and change volume, F is full screen. Files are not kept after you close it.'],
        [h('b', null, 'PDF Reader'), ': open a PDF from your device, scroll, zoom and jump to a page. Its reading engine downloads only the first time you open it.'],
        [h('b', null, 'Tetris'), ': arrows move, Up rotates, Space drops, C holds, P pauses. On phones, use the buttons or swipe.'],
        [h('b', null, 'Web shortcuts'), ': right-click the desktop (or use the start menu) and choose Add web shortcut. Type an address such as web.whatsapp.com, pick a name, and choose how it opens. Choose In its own browser tab, which is recommended. Sites like WhatsApp, Google and YouTube forbid being shown inside other pages, so they always open in their own tab.']
      ),
    ]),
    section('package', 'Ways to install an app', [
      list(
        [h('b', null, 'ZIP file: '), 'drop it on the desktop or pick it with the file chooser.'],
        [h('b', null, 'Folder: '), 'choose a folder that has an index.html in it.'],
        [h('b', null, 'GitHub: '), 'paste ', code('owner/repo'), ' or a full github.com link. The repository must be public.'],
        [h('b', null, 'Web address: '), 'a direct link to a ZIP file. Some sites block this; if so, download the ZIP and drop it instead.']
      ),
      h('p', null, 'Sharing: a link like ', code(`https://${OS.domain}/#install=github:owner/repo`), ' opens FunDesk WEB-OS and starts installing that repository.'),
    ]),
    section('check', 'Which ZIP files work?', [
      list(
        'Any ZIP with an index.html. It may sit inside a folder, like GitHub’s downloads.',
        'Plain HTML, CSS and JavaScript sites.',
        ['React, Vue, Svelte or Vite projects: install the ', h('b', null, 'built'), ' folder (usually ', code('dist'), ' or ', code('build'), '), not the source code.'],
        'Apps that need a server or a database of their own (PHP, Node, Python) cannot run here.'
      ),
      h('p', null, 'To control the name, icon and window size, add a ', code('webos.json'), ' file next to index.html. See the project README for the format.'),
    ]),
    section('windows', 'Windows, desktop and taskbar', [
      list(
        'Drag a window by its title bar. Drag its edges or corners to resize.',
        'Drag a window to the left or right edge to fill half the screen, or to the top to maximise it.',
        'Double-click a title bar to maximise or restore.',
        'Drag an icon to move it. On a phone, touch and drag. Drop it on another icon to swap places.',
        'Right-click (or long-press) an icon for Open, Pin to taskbar, Rename, Export as ZIP, Hide from desktop and Uninstall.',
        ['Hidden icons stay in the start menu. Bring them back from the desktop menu (', code('Show hidden icons'), ') or Settings → Desktop.'],
        'Right-click the desktop and choose Auto arrange icons to tidy everything.',
        'Right-click the desktop to install an app, change the wallpaper or open Settings.',
        'On a phone every window opens full screen. Use the taskbar to switch.'
      ),
    ]),
    section(
      'keyboard',
      'Keyboard shortcuts',
      h(
        'table',
        { class: 'help-table' },
        [
          [kbd('Alt', 'A'), 'Open the start menu'],
          [kbd('Alt', 'I'), 'Install an app'],
          [kbd('Alt', 'W'), 'Close the active window'],
          [kbd('Alt', 'M'), 'Minimise the active window'],
          [kbd('Alt', 'D'), 'Show the desktop'],
        ].map(([k, d]) => h('tr', null, h('td', null, k), h('td', null, d)))
      )
    ),
    section('sliders', 'Settings', [
      h('p', null, 'Open Settings from the desktop or the start menu. You can change:'),
      list(
        'Appearance: light, dark or automatic theme, accent colour, wallpaper (or your own picture), blur, animations, text size and corner style.',
        'Desktop: icon size, labels, sorting, which icons to show or hide, and single or double click to open.',
        'Windows: open maximised, snapping, remembering sizes, asking before closing, and opening apps in a browser tab.',
        'Taskbar: position, centred or left, auto-hide, clock format.',
        'Security: PIN lock and lock on start.',
        'Storage & backup: see space used, export or import a backup, or erase everything.',
      ),
    ]),
    section('drive', 'Your data and backups', [
      list(
        'Everything is stored inside this browser on this device. Nothing is uploaded anywhere.',
        'Clearing your browser’s site data for this address removes your apps. Make a backup first: Settings → Storage & backup → Export everything.',
        'A backup is a single .webos file. Use “Import a backup” in the same place on any device to get your apps and settings back.',
        'Each app has its own saved data. Uninstalling an app also deletes that data.',
        'To update an app, install the newer ZIP again. FunDesk WEB-OS offers to update it and keeps its saved data.'
      ),
    ]),
    section('download', 'Install FunDesk WEB-OS on your phone or computer', [
      list(
        ['Android (Chrome): menu ⋮ → ', h('b', null, 'Install app'), ' or ', h('b', null, 'Add to Home screen'), '.'],
        ['iPhone (Safari): Share → ', h('b', null, 'Add to Home Screen'), '.'],
        ['Desktop Chrome or Edge: click the install icon in the address bar, or the download button on the FunDesk WEB-OS taskbar.']
      ),
      h('p', null, 'Once installed, FunDesk WEB-OS opens like a normal app and works offline.'),
    ]),
    section('alert', 'Troubleshooting', [
      list(
        [h('b', null, 'An app will not open: '), 'FunDesk WEB-OS needs service workers. Private or incognito windows and some strict browser settings turn them off. Use a normal window.'],
        [h('b', null, 'The app window is blank: '), 'the ZIP may be source code, not a built site. Install the dist or build folder.'],
        [h('b', null, 'GitHub install fails: '), 'the repository must be public and the name spelled correctly. Otherwise download the ZIP and drop it in.'],
        [h('b', null, 'An app asks me to sign in or cannot reach its server: '), 'FunDesk WEB-OS runs static files only. Apps that call their own online services work only while you are online.'],
        [h('b', null, 'Something looks stuck: '), 'choose Restart in the start menu, or reload the page.'],
        [h('b', null, 'Start over: '), 'Settings → Storage & backup → Factory reset removes all apps and settings.']
      ),
    ]),
    section('shield', 'Privacy and safety', [
      list(
        'You do not need an account to use FunDesk WEB-OS. An account is only used in the Store for ratings, comments and requests. No tracking, no analytics.',
        'Apps run on the same address as FunDesk WEB-OS, so they are not fully isolated from each other. Only install apps from people you trust.',
        'The PIN lock keeps casual visitors out. It is not encryption.'
      ),
    ]),
  ];

  return h(
    'div',
    { class: 'help' },
    h('header', null, h('h1', null, 'FunDesk WEB-OS Help'), h('p', null, 'Everything you need to install and use web apps.')),
    sections,
    h('footer', null, `FunDesk WEB-OS ${OS.version} · ${OS.author} · `, h('a', { href: 'mailto:' + OS.email }, OS.email))
  );
}
