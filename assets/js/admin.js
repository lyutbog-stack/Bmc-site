/* BMC: редактор меню прошивок.
   Правит дерево, хранит черновик в localStorage и умеет сохранить data/firmware.js. */
(function () {
  'use strict';

  var DRAFT_KEY = 'bmc-firmware-draft';
  var treeEl = document.getElementById('admTree');
  var propsEl = document.getElementById('admProps');
  var msgEl = document.getElementById('admMsg');
  var countEl = document.getElementById('admCount');
  if (!treeEl) return;

  var state = null;     // { updated, tree }
  var selected = null;  // выбранный узел
  var parentOf = null;  // ссылка на массив-родитель выбранного узла

  var uid = 0;
  function newId(prefix) { uid += 1; return prefix + '-' + Date.now().toString(36) + uid; }

  var LEVEL_LABELS = [
    'Производитель',
    'Официальная или сторонняя прошивка',
    'Серия устройств',
    'Модель',
    'Контрольная плата',
    'SD или Web',
    'Прошивка'
  ];

  function isGroup(node) {
    return node.kind === 'group' || (node.children && node.children.length > 0);
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function fileData() {
    var src = window.BMC_FIRMWARE || { updated: '', tree: [] };
    return clone({ updated: src.updated || '', tree: src.tree || [] });
  }

  function readDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  }

  function msg(text, kind) {
    msgEl.textContent = text;
    msgEl.className = 'adm__msg' + (kind ? ' adm__msg--' + kind : '');
  }

  function today() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ---------- поиск ---------- */
  function findParent(list, node) {
    for (var i = 0; i < list.length; i++) {
      if (list[i] === node) return list;
      if (list[i].children && list[i].children.length) {
        var r = findParent(list[i].children, node);
        if (r) return r;
      }
    }
    return null;
  }

  function countNodes(list) {
    var n = 0;
    list.forEach(function (item) {
      n += 1;
      if (item.children && item.children.length) n += countNodes(item.children);
    });
    return n;
  }

  /* ---------- отрисовка дерева ---------- */
  function renderTree() {
    treeEl.innerHTML = '';
    if (!state.tree.length) {
      var empty = document.createElement('p');
      empty.className = 'adm__empty';
      empty.textContent = 'Пока пусто. Нажмите «Добавить производителя».';
      treeEl.appendChild(empty);
      countEl.textContent = '0';
      return;
    }
    treeEl.appendChild(buildList(state.tree));
    countEl.textContent = countNodes(state.tree) + ' эл.';
  }

  function buildList(list) {
    var ul = document.createElement('ul');
    list.forEach(function (node) {
      var li = document.createElement('li');

      var btn = document.createElement('button');
      btn.type = 'button';
      var isLeaf = !isGroup(node);
      btn.className = 'adm__node' + (isLeaf ? ' adm__node--fw' : '');
      if (node === selected) btn.setAttribute('aria-selected', 'true');

      var dot = document.createElement('span');
      dot.className = 'adm__dot';
      btn.appendChild(dot);

      var name = document.createElement('b');
      name.textContent = node.name || '(без названия)';
      btn.appendChild(name);

      var meta = document.createElement('small');
      if (isLeaf) {
        meta.textContent = node.file ? 'файл' : 'без файла';
      } else {
        meta.textContent = node.children.length + ' шт.';
      }
      btn.appendChild(meta);

      btn.addEventListener('click', function () {
        selected = node;
        parentOf = findParent(state.tree, node);
        renderTree();
        renderProps();
      });

      li.appendChild(btn);
      if (node.children && node.children.length) li.appendChild(buildList(node.children));
      ul.appendChild(li);
    });
    return ul;
  }

  /* ---------- свойства ---------- */
  function renderProps() {
    propsEl.innerHTML = '';
    if (!selected) {
      var p = document.createElement('p');
      p.className = 'adm__empty';
      p.textContent = 'Выберите пункт в дереве.';
      propsEl.appendChild(p);
      return;
    }

    var isLeaf = !isGroup(selected);

    var level = document.createElement('p');
    level.className = 'adm__empty';
    level.style.margin = '0 0 16px';
    level.textContent = 'Уровень: ' + (LEVEL_LABELS[nodeDepth(selected)] || 'Дополнительный уровень');
    propsEl.appendChild(level);

    propsEl.appendChild(field('Название', 'input', selected.name, function (v) {
      selected.name = v;
      edited();
    }));

    propsEl.appendChild(field('Пояснение', 'input', selected.note || '', function (v) {
      selected.note = v;
      edited();
    }));

    if (isLeaf) {
      propsEl.appendChild(field('Ссылка на файл', 'input', selected.file || '', function (v) {
        selected.file = v;
        edited();
      }));
      var hint = document.createElement('p');
      hint.className = 'adm__empty';
      hint.style.margin = '0 0 16px';
      hint.textContent = 'Пустая ссылка означает, что файл выдаётся по запросу в Telegram.';
      propsEl.appendChild(hint);
    }

    var actions = document.createElement('div');
    actions.className = 'adm__actions';

    actions.appendChild(button(isLeaf ? 'Сделать группой' : 'Добавить пункт', function () {
      var node = { id: newId('ch'), name: 'Новый пункт', note: '', file: '', children: [] };
      if (isLeaf) {
        selected.kind = 'group';
        selected.children = [node];
      } else {
        selected.children.push(node);
      }
      // выделяем новый пункт, чтобы сразу можно было его переименовать,
      // а «Удалить» и «Выше/Ниже» относились к нему, а не к родительской группе
      selected = node;
      parentOf = findParent(state.tree, node);
      changed();
    }));

    actions.appendChild(button('Выше', function () { move(-1); }));
    actions.appendChild(button('Ниже', function () { move(1); }));
    actions.appendChild(button('Удалить', function () { remove(); }, true));

    propsEl.appendChild(actions);
  }

  function nodeDepth(target) {
    var found = -1;
    function walk(list, depth) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] === target) { found = depth; return true; }
        if (list[i].children && walk(list[i].children, depth + 1)) return true;
      }
      return false;
    }
    walk(state.tree, 0);
    return found < 0 ? 0 : found;
  }

  function field(labelText, tag, value, onInput) {
    var label = document.createElement('label');
    label.className = 'adm__field';
    var span = document.createElement('span');
    span.textContent = labelText;
    var input = document.createElement(tag);
    input.value = value;
    input.addEventListener('input', function () { onInput(input.value); });
    label.appendChild(span);
    label.appendChild(input);
    return label;
  }

  function button(text, handler, danger) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (danger ? ' btn--ghost' : '');
    b.textContent = text;
    b.addEventListener('click', handler);
    return b;
  }

  function move(dir) {
    if (!parentOf || !selected) return;
    var i = parentOf.indexOf(selected);
    var j = i + dir;
    if (j < 0 || j >= parentOf.length) return;
    parentOf[i] = parentOf[j];
    parentOf[j] = selected;
    changed();
  }

  function remove() {
    if (!parentOf || !selected) return;
    var kids = selected.children ? selected.children.length : 0;
    var text = kids
      ? 'Удалить «' + selected.name + '» вместе с вложенными (' + kids + ')?'
      : 'Удалить «' + selected.name + '»?';
    if (!window.confirm(text)) return;
    var i = parentOf.indexOf(selected);
    if (i >= 0) parentOf.splice(i, 1);
    selected = null;
    parentOf = null;
    changed();
    renderProps();
  }

  function changed() {
    writeDraft();
    renderTree();
    renderProps();
    msg('Изменения в черновике. Нажмите «Сохранить в data/firmware.js», чтобы обновить сайт.', 'warn');
  }

  /* Правка текстового поля: черновик пишем сразу, а свойства не перерисовываем,
     иначе поле теряет фокус и курсор на каждом символе. */
  function edited() {
    writeDraft();
    renderTree();
    msg('Изменения в черновике. Нажмите «Сохранить в data/firmware.js», чтобы обновить сайт.', 'warn');
  }

  /* ---------- сохранение ---------- */
  function serialize() {
    state.updated = today();
    return '/* Данные для страницы "Прошивки". Обновлено: ' + state.updated + ' */\n'
      + 'window.BMC_FIRMWARE = ' + JSON.stringify(state, null, 2) + ';\n';
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/javascript;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function saveToFile() {
    var text = serialize();
    writeDraft();

    if (window.showSaveFilePicker) {
      window.showSaveFilePicker({
        suggestedName: 'firmware.js',
        types: [{ description: 'JavaScript', accept: { 'text/javascript': ['.js'] } }]
      }).then(function (handle) {
        return handle.createWritable().then(function (w) {
          return w.write(text).then(function () { return w.close(); });
        });
      }).then(function () {
        msg('Файл сохранён. Замените им data/firmware.js в папке сайта и обновите его на хостинге.', 'ok');
      }).catch(function (err) {
        if (err && err.name === 'AbortError') { msg('Сохранение отменено.'); return; }
        download('firmware.js', text);
        msg('Браузер не дал доступ к записи. Файл скачан, положите его в data/ вместо старого.', 'warn');
      });
    } else {
      download('firmware.js', text);
      msg('Браузер не поддерживает прямую запись. Файл скачан, положите его в data/ вместо старого.', 'warn');
    }
  }

  /* ---------- запуск ---------- */
  function init() {
    var draft = readDraft();
    if (draft && draft.tree) {
      state = draft;
      msg('Загружен черновик из браузера. «Отменить изменения» вернёт файл с диска.', 'warn');
    } else {
      state = fileData();
      msg('Загружен файл data/firmware.js. Черновика нет.', '');
    }
    if (!state.updated) state.updated = today();
    renderTree();
    renderProps();
  }

  document.getElementById('admAddRoot').addEventListener('click', function () {
    state.tree.push({ id: newId('br'), name: 'Новый производитель', note: '', file: '', kind: 'group', children: [] });
    changed();
  });

  document.getElementById('admSave').addEventListener('click', saveToFile);

  document.getElementById('admDownloadJs').addEventListener('click', function () {
    download('firmware.js', serialize());
    msg('firmware.js скачан.', 'ok');
  });

  document.getElementById('admDownloadJson').addEventListener('click', function () {
    download('firmware.json', JSON.stringify(state, null, 2), 'application/json');
    msg('JSON скачан, для резервной копии.', 'ok');
  });

  document.getElementById('admReset').addEventListener('click', function () {
    if (!window.confirm('Отменить все правки и вернуться к файлу с диска?')) return;
    localStorage.removeItem(DRAFT_KEY);
    selected = null;
    parentOf = null;
    state = fileData();
    renderTree();
    renderProps();
    msg('Правки отменены, загружен файл с диска.', 'ok');
  });

  init();
})();
