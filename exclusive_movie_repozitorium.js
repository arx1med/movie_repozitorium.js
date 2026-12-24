(function () {
  'use strict';

  var PLUGIN_NAME = '∑xcLusi√e';
  var PLUGIN_FULL_NAME = '∑xcLusi√e movie repozitorium';
  var PLUGIN_VERSION = '2.2.0';

  // Впиши сюди URL свого Cloudflare Worker, якщо в браузері (lampa.mx) публічні проксі ріжуть сайти:
  // Наприклад: 'https://exclusive-proxy.your-name.workers.dev/?url='
  var CUSTOM_WORKER = '';

  var SOURCES = [
    {
      id: 'uakino',
      title: 'UAKino',
      origin: 'https://uakino.best',
      searchPaths: [
        '/ua/index.php?do=search&subaction=search&story={q}',
        '/index.php?do=search&subaction=search&story={q}'
      ],
      linkRe: /\/(\d+)-[^"']+\.html$/i
    },
    {
      id: 'uaserials',
      title: 'UASerials',
      origin: 'https://uaserials.my',
      searchPaths: ['/index.php?do=search&subaction=search&story={q}'],
      linkRe: /\/(\d+)-[^"']+\.html$/i
    },
    {
      id: 'eneyida',
      title: 'Eneyida',
      origin: 'https://eneyida.tv',
      searchPaths: ['/index.php?do=search&subaction=search&story={q}'],
      linkRe: /\/(\d+)-[^"']+\.html$/i
    },
    {
      id: 'uafix',
      title: 'UAFix',
      origin: 'https://uafix.net',
      searchPaths: ['/index.php?do=search&subaction=search&story={q}'],
      linkRe: /^\/(?!page\/|tags\/|xfsearch\/|user\/|index)[a-z-]+\/[a-z0-9-]+\/$/i
    }
  ];

  var PROXY_BUILDERS = [
    function (u) { return { url: 'https://corsproxy.io/?' + encodeURIComponent(u), json: false }; },
    function (u) { return { url: 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u), json: false }; },
    function (u) { return { url: 'https://api.allorigins.win/get?url=' + encodeURIComponent(u), json: true }; },
    function (u) { return { url: 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u), json: false }; }
  ];

  function resolveUrl(url, baseUrl) {
    if (!url) return '';
    url = String(url).trim().replace(/&amp;/g, '&');
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (/^https?:\/\//i.test(url)) return url;
    try {
      return new URL(url, baseUrl).toString();
    } catch (e) {
      return String(baseUrl || '').replace(/\/+$/, '') + '/' + url.replace(/^\/+/, '');
    }
  }

  function decodeEntities(str) {
    return String(str || '')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&laquo;/g, '«')
      .replace(/&raquo;/g, '»')
      .replace(/&nbsp;/g, ' ');
  }

  function isBlocked(html) {
    if (typeof html !== 'string' || html.length < 120) return true;
    return /Just a moment|cf-browser-verification|Attention Required|ddos-guard|enable javascript/i.test(html);
  }

  function extractTextFromResponse(data, isJson) {
    if (!data) return '';
    if (typeof data === 'string') {
      if (isJson) {
        try {
          var parsed = JSON.parse(data);
          return parsed && parsed.contents ? String(parsed.contents) : '';
        } catch (e) {
          return '';
        }
      }
      return data;
    }
    if (typeof data === 'object' && data.contents) return String(data.contents);
    return '';
  }

  function requestGet(targetUrl, onSuccess, onError) {
    var queue = [];
    if (CUSTOM_WORKER) {
      queue.push({
        url: CUSTOM_WORKER + encodeURIComponent(targetUrl),
        json: false
      });
    }
    PROXY_BUILDERS.forEach(function (fn) {
      queue.push(fn(targetUrl));
    });

    function next(i) {
      if (i >= queue.length) {
        onError('Проксі/сайт заблокував запит (додай CUSTOM_WORKER)');
        return;
      }

      var step = queue[i];
      var net = new Lampa.Reguest();
      net.timeout(12000);

      net.silent(
        step.url,
        function (data) {
          var html = extractTextFromResponse(data, step.json);
          if (!isBlocked(html)) {
            onSuccess(html);
          } else {
            next(i + 1);
          }
        },
        function () {
          next(i + 1);
        },
        false,
        { dataType: step.json ? 'json' : 'text' }
      );
    }

    next(0);
  }

  function parseCards(html, source) {
    var results = [];
    var seen = {};
    var re = /<a\b[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    var match;

    while ((match = re.exec(html)) !== null) {
      var href = resolveUrl(match[1], source.origin);
      if (!href || seen[href]) continue;

      var path = '';
      try {
        path = new URL(href).pathname;
      } catch (e) {
        continue;
      }

      if (!source.linkRe.test(path)) continue;

      var rawInner = match[2];
      var hMatch = rawInner.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
      var title = decodeEntities((hMatch ? hMatch[1] : rawInner).replace(/<[^>]*>/g, ' '))
        .replace(/\s+(онлайн|дивитис[ья]|смотреть)(\s.*)?$/i, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!title || title.length < 2 || /^(дивитис[ья]|детальніше|watch|play)$/i.test(title)) continue;

      seen[href] = true;
      results.push({ title: title, url: href });
      if (results.length >= 25) break;
    }

    return results;
  }

  function decodePlayerjs(file) {
    if (!/^#2/.test(file)) return null;
    var s = file.slice(2).replace(/\\\//g, '/');

    function isTrash(chunk) {
      try {
        return /^[a-z]{2,12}_[0-9a-f]{16,64}$/i.test(atob(chunk));
      } catch (e) {
        return false;
      }
    }

    function removeOne() {
      var runs = [];
      var re = /\/\/([A-Za-z0-9+]+={0,2})/g;
      var m;
      while ((m = re.exec(s)) !== null) {
        runs.push({ at: m.index, run: m[1] });
        re.lastIndex = m.index + 1;
      }
      for (var i = 0; i < runs.length; i++) {
        var r = runs[i];
        if (/=$/.test(r.run) && isTrash(r.run)) {
          s = s.slice(0, r.at) + s.slice(r.at + 2 + r.run.length);
          return true;
        }
      }
      for (var j = 0; j < runs.length; j++) {
        var r2 = runs[j];
        for (var len = r2.run.length - (r2.run.length % 4); len >= 8; len -= 4) {
          if (isTrash(r2.run.slice(0, len))) {
            s = s.slice(0, r2.at) + s.slice(r2.at + 2 + len);
            return true;
          }
        }
      }
      return false;
    }

    for (var guard = 0; guard < 200 && removeOne(); guard++) {}
    try {
      var out = decodeURIComponent(escape(atob(s)));
      return /^\s*(\[|https?:|\{)/.test(out) ? out : null;
    } catch (e) {
      return null;
    }
  }

  function jsString(html, key) {
    var re = new RegExp('[\\s,{]' + key + '\\s*:\\s*([\'"])((?:\\\\.|(?!\\1)[\\s\\S])*)\\1');
    var m = html.match(re);
    return m ? m[2].replace(/\\(.)/g, function (_, c) { return c === 'n' ? '\n' : c; }) : null;
  }

  function parseQualities(str) {
    var out = {};
    String(str || '').split(/,(?=\s*(?:\[|https?:|\/\/))/).forEach(function (part) {
      var m = part.trim().match(/^\[([^\]]*)\](.+)$/);
      if (m) {
        out[m[1]] = resolveUrl(m[2].split(' or ')[0], 'https://ashdi.vip');
      } else if (part.trim()) {
        out.auto = resolveUrl(part.trim().split(' or ')[0], 'https://ashdi.vip');
      }
    });
    return out;
  }

  function parseSubtitles(str) {
    if (!str) return [];
    return String(str)
      .split(/,(?=\s*\[)/)
      .map(function (part) {
        var m = part.trim().match(/^\[([^\]]*)\](.+)$/);
        return m
          ? { label: m[1], url: resolveUrl(m[2].trim(), 'https://ashdi.vip') }
          : { label: 'Субтитри', url: resolveUrl(part.trim(), 'https://ashdi.vip') };
      })
      .filter(function (s) { return /^https?:/.test(s.url); });
  }

  function flattenFolders(nodes, path, out) {
    (nodes || []).forEach(function (n) {
      if (Array.isArray(n.folder)) {
        flattenFolders(n.folder, path.concat(n.title || ''), out);
      } else if (n.file) {
        out.push({
          group: path.join(' · ') || 'Основне',
          title: n.title || 'Відео',
          file: n.file,
          subtitle: n.subtitle || ''
        });
      }
    });
    return out;
  }

  function parsePlayerjs(html) {
    var file = jsString(html, 'file');
    if (!file) return null;
    var subtitle = jsString(html, 'subtitle') || '';
    var trimmed = file.trim();

    if (trimmed[0] === '#') {
      var decoded = decodePlayerjs(trimmed);
      if (!decoded) return null;
      trimmed = decoded.trim();
    }

    if (trimmed[0] === '[' && /^\[\s*\{/.test(trimmed)) {
      try {
        return { items: flattenFolders(JSON.parse(trimmed), [], []) };
      } catch (e) {
        return null;
      }
    }

    return { items: [{ group: 'Фільм', title: 'Дивитись', file: trimmed, subtitle: subtitle }] };
  }

  function extractIframes(html, origin) {
    var found = [];
    var re = /<iframe\b[^>]+(?:src|data-src)=["']([^"']+)["'][^>]*>/gi;
    var m;
    while ((m = re.exec(html)) !== null) {
      var src = resolveUrl(m[1], origin);
      if (/youtube|youtu\.be|trailer|\.(js|css|png|jpg)/i.test(src)) continue;
      if (found.indexOf(src) < 0) found.push(src);
    }
    return found;
  }

  function buildPlayerObject(movieTitle, ep) {
    var qualities = parseQualities(ep.file);
    var keys = Object.keys(qualities);
    if (!keys.length) return null;

    var bestKey = keys.sort(function (a, b) {
      return (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0);
    })[0];

    var obj = {
      title: movieTitle + (ep.title && ep.title !== 'Дивитись' ? ' — ' + ep.title : ''),
      url: qualities[bestKey]
    };

    if (keys.length > 1) obj.quality = qualities;
    var subs = parseSubtitles(ep.subtitle);
    if (subs.length) obj.subtitles = subs;
    return obj;
  }

  function playEntry(movieTitle, ep, allItems) {
    var first = buildPlayerObject(movieTitle, ep);
    if (!first) {
      Lampa.Noty.show('Порожнє посилання на потік');
      return;
    }

    var playlist = allItems
      .map(function (item) { return buildPlayerObject(movieTitle, item); })
      .filter(Boolean);

    Lampa.Player.play(first);
    if (playlist.length > 1) Lampa.Player.playlist(playlist);
  }

  function showEpisodesMenu(movieTitle, items) {
    if (items.length === 1) {
      playEntry(movieTitle, items[0], items);
      return;
    }

    Lampa.Select.show({
      title: 'Серії / Озвучка',
      items: items.map(function (ep) {
        return { title: ep.title, subtitle: ep.group, ep: ep };
      }),
      onSelect: function (picked) {
        playEntry(movieTitle, picked.ep, items);
      },
      onBack: function () {
        Lampa.Controller.toggle('full_start');
      }
    });
  }

  function loadIframePlayer(title, iframeUrl) {
    Lampa.Noty.show('Розбір потоку...');
    requestGet(
      iframeUrl,
      function (html) {
        var parsed = parsePlayerjs(html);
        if (!parsed || !parsed.items.length) {
          Lampa.Noty.show('Не вдалося знайти відео в плеєрі');
          return;
        }
        showEpisodesMenu(title, parsed.items);
      },
      function (err) {
        Lampa.Noty.show('Плеєр: ' + err);
      }
    );
  }

  function openMoviePage(movieTitle, item) {
    Lampa.Noty.show('Завантаження плеєрів...');
    requestGet(
      item.url,
      function (html) {
        var inline = parsePlayerjs(html);
        if (inline && inline.items.length) {
          showEpisodesMenu(item.title || movieTitle, inline.items);
          return;
        }

        var iframes = extractIframes(html, item.url);
        if (!iframes.length) {
          Lampa.Noty.show('Плеєри на сторінці не знайдено');
          return;
        }

        if (iframes.length === 1) {
          loadIframePlayer(item.title || movieTitle, iframes[0]);
          return;
        }

        Lampa.Select.show({
          title: 'Вибір плеєра',
          items: iframes.map(function (src, i) {
            var host = 'Плеєр #' + (i + 1);
            try { host = new URL(src).hostname; } catch (e) {}
            return { title: host, subtitle: src, src: src };
          }),
          onSelect: function (picked) {
            loadIframePlayer(item.title || movieTitle, picked.src);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function (err) {
        Lampa.Noty.show('Картка: ' + err);
      }
    );
  }

  function searchSource(movieTitle, source, query, pathIdx) {
    pathIdx = pathIdx || 0;
    if (pathIdx >= source.searchPaths.length) {
      Lampa.Noty.show(source.title + ': не вдалося завантажити пошук');
      return;
    }

    var url = source.origin + source.searchPaths[pathIdx].replace('{q}', encodeURIComponent(query));
    if (pathIdx === 0) Lampa.Noty.show('Пошук у ' + source.title + '...');

    requestGet(
      url,
      function (html) {
        var items = parseCards(html, source);
        if (!items.length && pathIdx + 1 < source.searchPaths.length) {
          searchSource(movieTitle, source, query, pathIdx + 1);
          return;
        }
        if (!items.length) {
          Lampa.Noty.show(source.title + ': нічого не знайдено');
          return;
        }

        Lampa.Select.show({
          title: source.title + ' — ' + query,
          items: items.map(function (i) {
            return { title: i.title, subtitle: i.url, item: i };
          }),
          onSelect: function (picked) {
            openMoviePage(movieTitle, picked.item);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function () {
        searchSource(movieTitle, source, query, pathIdx + 1);
      }
    );
  }

  function openMenu(query) {
    Lampa.Select.show({
      title: PLUGIN_NAME + (query ? ' — ' + query : ''),
      items: SOURCES.map(function (s) {
        return { title: s.title, subtitle: s.origin, source: s };
      }),
      onSelect: function (picked) {
        if (query) {
          searchSource(query, picked.source, query, 0);
        } else {
          Lampa.Input.edit(
            { title: 'Пошук у ' + picked.source.title, value: '', free: true, nosave: true },
            function (val) {
              var q = (val || '').trim();
              if (q) searchSource(q, picked.source, q, 0);
            }
          );
        }
      },
      onBack: function () {
        Lampa.Controller.toggle('full_start');
      }
    });
  }

  function addLeftMenuButton() {
    if (!window.Lampa || !Lampa.Menu) return;
    try {
      Lampa.Menu.add({
        title: PLUGIN_NAME,
        component: 'exclusive_ua_gh',
        onSelect: function () {
          openMenu('');
        }
      });
    } catch (e) {}
  }

  function startPlugin() {
    if (window.exclusive_ua_gh_ready) return;
    window.exclusive_ua_gh_ready = true;

    if (Lampa.Manifest && Lampa.Manifest.plugins) {
      Lampa.Manifest.plugins.push({
        type: 'video',
        version: PLUGIN_VERSION,
        name: PLUGIN_FULL_NAME,
        description: 'UAKino, UASerials, Eneyida, UAFix для Lampa',
        component: 'exclusive_ua_gh'
      });
    }

    addLeftMenuButton();

    Lampa.Listener.follow('full', function (e) {
      if (e.type !== 'complite' && e.type !== 'complete') return;
      var movie = e.data && e.data.movie;
      if (!movie || !e.object || !e.object.activity) return;

      var render = e.object.activity.render();
      var container = render.find('.full-start-new__buttons, .full-start__buttons');
      if (!container.length || container.find('.button--exclusive-ua-gh').length) return;

      var btn = $(
        '<div class="full-start__button selector button--exclusive-ua-gh">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
            '<circle cx="12" cy="12" r="10"></circle>' +
            '<polygon points="10 8 16 12 10 16 10 8" fill="currentColor"></polygon>' +
          '</svg>' +
          '<span>' + PLUGIN_NAME + '</span>' +
        '</div>'
      );

      btn.on('hover:enter', function () {
        var q = movie.title || movie.name || movie.original_title || movie.original_name || '';
        openMenu(q);
      });

      container.append(btn);
    });
  }

  if (window.appready) {
    startPlugin();
  } else {
    Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') startPlugin();
    });
  }
})();
