/* BMC: каскадное меню выбора прошивки.
   Данные берёт из window.BMC_FIRMWARE (data/firmware.js). */
(function () {
  'use strict';

  var root = document.getElementById('fw');
  var out = document.getElementById('fwResult');
  if (!root || !window.BMC_FIRMWARE) return;

  var tree = window.BMC_FIRMWARE.tree || [];
  var LABELS = [
    'Производитель',
    'Официальная или сторонняя',
    'Серия устройств',
    'Модель',
    'Контрольная плата',
    'SD или Web',
    'Прошивка'
  ];
  var openPath = [];   // открытые узлы по уровням
  var selected = null; // выбранная прошивка
  var refocus = null;  // { depth, node }: кнопку нужно вернуть в фокус после перерисовки

  function isGroup(node) {
    return node.kind === 'group' || (node.children && node.children.length > 0);
  }

  function label(depth) {
    return LABELS[depth] || 'Уровень ' + (depth + 1);
  }

  function openAt(depth, node, keepFocus) {
    // уже открыт: не перерисовываем, иначе наведение зациклит рендер
    if (openPath[depth] === node) return;
    openPath = openPath.slice(0, depth);
    openPath[depth] = node;
    if (selected) {
      selected = null;
      out.hidden = true;
    }
    // наведение мышью не должно забирать клавиатурный фокус
    refocus = keepFocus ? { depth: depth, node: node } : null;
    render();
  }

  function pick(leaf) {
    selected = leaf;
    refocus = { depth: openPath.length, node: leaf };
    render();
    showResult();
  }

  function render() {
    root.innerHTML = '';
    var maxDepth = openPath.length; // столбцов на один больше, чем открытых узлов
    for (var d = 0; d <= maxDepth; d++) {
      var items = d === 0 ? tree : (openPath[d - 1].children || []);
      if (!items.length) break;

      var col = document.createElement('div');
      col.className = 'fw__col';

      var head = document.createElement('div');
      head.className = 'fw__col-head';
      head.textContent = label(d);
      col.appendChild(head);

      (function (depth, list) {
        list.forEach(function (node) {
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'fw__item';
          var hasKids = isGroup(node);
          if (hasKids) {
            button.classList.add('fw__item--group');
            if (openPath[depth] === node) button.setAttribute('aria-expanded', 'true');
          } else {
            button.classList.add('fw__item--leaf');
            if (selected === node) button.setAttribute('aria-pressed', 'true');
          }

          var name = document.createElement('span');
          name.className = 'fw__name';
          name.textContent = node.name;
          button.appendChild(name);

          if (node.note) {
            var note = document.createElement('span');
            note.className = 'fw__sub';
            note.textContent = node.note;
            button.appendChild(note);
          }

          if (hasKids) {
            button.addEventListener('mouseenter', function () { openAt(depth, node, false); });
            button.addEventListener('click', function () { openAt(depth, node); });
          } else {
            button.addEventListener('click', function () { pick(node); });
          }

          button.addEventListener('focus', function () {
            // переход с клавиатуры: после перерисовки фокус возвращаем на этот же пункт
            if (hasKids) openAt(depth, node, true);
          });

          col.appendChild(button);
        });
      })(d, items);

      root.appendChild(col);
    }

    // Перерисовка уничтожила нажатую кнопку: возвращаем фокус на её место,
    // иначе переход по Tab начинается с начала страницы.
    if (refocus) {
      var back = findButton(refocus.depth, refocus.node);
      refocus = null;
      if (back) back.focus({ preventScroll: true });
    }

    // прокрутка к последнему столбцу, если не влезает по ширине
    var cols = root.querySelectorAll('.fw__col');
    if (cols.length > 1) {
      var last = cols[cols.length - 1];
      if (last.offsetLeft + last.offsetWidth > root.scrollLeft + root.clientWidth) {
        root.scrollTo({ left: last.offsetLeft - 16, behavior: 'smooth' });
      }
    }
  }

  function findButton(depth, node) {
    var col = root.children[depth];
    if (!col) return null;
    var items = col.querySelectorAll('.fw__item');
    var list = depth === 0 ? tree : (openPath[depth - 1].children || []);
    for (var i = 0; i < list.length && i < items.length; i++) {
      if (list[i] === node) return items[i];
    }
    return null;
  }

  function pathTo(leaf) {
    var parts = [];
    function walk(list, trail) {
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        var next = trail.concat(n);
        if (n === leaf) { parts = next; return true; }
        if (n.children && n.children.length && walk(n.children, next)) return true;
      }
      return false;
    }
    walk(tree, []);
    return parts;
  }

  function showResult() {
    if (!selected) { out.hidden = true; return; }

    var trail = pathTo(selected);
    out.hidden = false;
    out.innerHTML = '';

    var crumbs = document.createElement('div');
    crumbs.className = 'fw-result__path';
    crumbs.textContent = trail.map(function (n) { return n.name; }).join(' / ');
    out.appendChild(crumbs);

    var title = document.createElement('h2');
    title.textContent = selected.name;
    out.appendChild(title);

    if (selected.note) {
      var note = document.createElement('p');
      note.className = 'fw-result__note';
      note.textContent = selected.note;
      out.appendChild(note);
    }

    var actions = document.createElement('div');
    actions.className = 'btn-row';

    if (selected.file) {
      var a = document.createElement('a');
      a.className = 'btn btn--tg';
      a.href = selected.file;
      a.textContent = 'Скачать';
      a.target = '_blank';
      a.rel = 'noopener';
      actions.appendChild(a);
    }

    var tg = document.createElement('a');
    tg.className = selected.file ? 'btn btn--ghost' : 'btn btn--tg';
    tg.href = 'https://t.me/bmczakaz';
    tg.target = '_blank';
    tg.rel = 'noopener';
    tg.textContent = selected.file ? 'Вопрос по установке' : 'Запросить файл в Telegram';
    actions.appendChild(tg);

    out.appendChild(actions);
  }

  render();
})();
