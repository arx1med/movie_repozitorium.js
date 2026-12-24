(function () {
  'use strict';

  var PLUGIN_NAME = '∑xcLusi√e movie repozitorium';
  var PLUGIN_VERSION = '2.0.0';

  // Якщо плануєш запускати в браузері або на Samsung/LG TV, впиши сюди свій Cloudflare Worker,
  // наприклад: 'https://my-proxy.workers.dev/?url='
  var CUSTOM_WORKER = '';

  var BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

  var SOURCES = [
    {
      id: 'uakino',
      title: 'UAKino',
      origin: 'https://uakino.best',
      linkRe: /\/(\d+)-[^"']+\.html$/i
    },
    {
      id: 'uaserials',
      title: 'UASerials',
      origin: 'https://uaserials.my',
      linkRe: /\/(\d+)-[^"']+\.html$/i
    },
    {
      id: 'eneyida',
      title: 'Eneyida',
      origin: 'https://eneyida.tv',
      linkRe: /\/(\d+)-[^"']+\.html$/i
    },
    {
      id: 'uafix',
      title: 'UAFlix',
      origin: 'https://uafix.net',
      linkRe: /^\/(?!page\/|tags\/|xfsearch\/|user\/|index)[a-z-]+\/[a-z0-9-]+\/$/i
    }
  ];

  var FALLBACK_PROXIES = [
    function (u) { return 'https://corsproxy.io/?' + encodeURIComponent(u); },
    function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); }
  ];

  function resolveUrl(url, baseUrl) {
    if (!url) return '';
    url = String(url).trim().replace(/&/g, '&');
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (/^https?:\/\//i.test(url)) return url;
    try {
      return new URL(url, baseUrl).toString();
    } catch (e) {
      return baseUrl.replace(/\/+$/, '') + '/' + url.replace(/^\/+/, '');
    }
  }

  function decodeEntities(str) {
    return String(str || '')
      .replace(/"/g, '"')
      .replace(/'/g, "'")
      .replace(/'/g, "'")
      .replace(/&/g, '&')
      .replace(/«/g, '«')
      .replace(/»/g, '»')
      .replace(/ /g, ' ');
  }

  function isBlocked(html) {
    return typeof html !== 'string' || html.length < 100 || /Just a moment|cf-browser-verification|Attention Required/i.test(html);
  }

  // Запит: спочатку native (для Android Lampa), потім Worker (якщо є), потім публічні проксі
  function requestText(targetUrl, options, onSuccess, onError) {
    options = options || {};
    var method = options.method || 'GET';
    var body = options.body || false;
    var referer = options.referer || targetUrl.replace(/^(https?:\/\/[^/]+).*$/, '$1/');

    var hasNative = typeof new Lampa.Reguest()['native'] === 'function';
    var queue = [];

    if (hasNative) queue.push({ type: 'native' });
    if (CUSTOM_WORKER) queue.push({ type: 'worker' });
    FALLBACK_PROXIES.forEach(function (fn) {
      if (method === 'GET') queue.push({ type: 'proxy', fn: fn });
    });
    queue.push({ type: 'silent' });

    function tryNext(idx) {
      if (idx >= queue.length) {
        onError('Не вдалося завантажити дані (перевір інтернет або додай CUSTOM_WORKER)');
        return;
      }

      var step = queue[idx];
      var net = new Lampa.Reguest();
      net.timeout(15000);

      var url = targetUrl;
      var headers = {};

      if (step.type === 'native') {
        headers = {
          'User-Agent': BROWSER_UA,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'uk-UA,uk;q=0.9,en;q=0.8',
          'Referer': referer
        };
        if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      } else if (step.type === 'worker') {
        url = CUSTOM_WORKER + encodeURIComponent(targetUrl) + (referer ? '&referer=' + encodeURIComponent(referer) : '');
        if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      } else if (step.type === 'proxy') {
        url = step.fn(targetUrl);
      }

      var ok = function (data) {
        var text = typeof data === 'string' ? data : '';
        if (!isBlocked(text)) {
          onSuccess(text);
        } else {
          tryNext(idx + 1);
        }
      };

      var fail = function () {
        tryNext(idx + 1);
      };

      if (step.type === 'native') {
        net['native'](url, ok, fail, body, { dataType: 'text', headers: headers });
      } else {
        net.silent(url, ok, fail, body, { dataType: 'text', headers: headers });
      }
    }

    tryNext(0);
  }

  // Пошук на DLE-сайті (спочатку POST, потім GET)
  function searchSource(movieTitle, source, query) {
    Lampa.Noty.show('Пошук у ' + source.title + '...');
    var postUrl = source.origin + '/index.php?do=search';
    var postBody = 'do=search&subaction=search&search_start=0&full_search=0&result_from=1&story=' + encodeURIComponent(query);
    var getUrl = source.origin + '/index.php?do=search&subaction=search&story=' + encodeURIComponent(query);

    function handleHtml(html) {
      var items = parseCards(html, source);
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
          openMoviePage(movieTitle, picked.item, source);
        },
        onBack: function () {
          Lampa.Controller.toggle('full_start');
        }
      });
    }

    requestText(
      postUrl,
      { method: 'POST', body: postBody, referer: source.origin + '/' },
      handleHtml,
      function () {
        requestText(
          getUrl,
          { method: 'GET', referer: source.origin + '/' },
          handleHtml,
          function (err) {
            Lampa.Noty.show(source.title + ': ' + err);
          }
        );
      }
    );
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

  // Декодер шифрування Playerjs (#2...)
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
    return String(str).split(/,(?=\s*\[)/).map(function (part) {
      var m = part.trim().match(/^\[([^\]]*)\](.+)$/);
      return m
        ? { label: m[1], url: resolveUrl(m[2].trim(), 'https://ashdi.vip') }
        : { label: 'Субтитри', url: resolveUrl(part.trim(), 'https://ashdi.vip') };
    }).filter(function (s) { return /^https?:/.test(s.url); });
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

    var looseRe = /(?:https?:)?\/\/(?:[a-z0-9-]+\.)*(?:ashdi\.vip|tortuga\.[a-z]+|zetvideo\.net|[a-z0-9-]*hdvb[a-z0-9-]*\.[a-z]+)\/[^"'\s<>\\]+/gi;
    while ((m = looseRe.exec(html)) !== null) {
      var src2 = resolveUrl(m[0], origin);
      if (found.indexOf(src2) < 0) found.push(src2);
    }
    return found;
  }

  function openMoviePage(movieTitle, item, source) {
    Lampa.Noty.show('Завантаження плеєрів...');

    requestText(
      item.url,
      { referer: source.origin + '/' },
      function (html) {
        var iframes = extractIframes(html, source.origin);

        // Спочатку перевіримо, чи немає Playerjs прямо на сторінці
        var inline = parsePlayerjs(html);
        if (inline && inline.items.length) {
          showEpisodesMenu(item.title || movieTitle, inline.items);
          return;
        }

        if (!iframes.length) {
          Lampa.Noty.show('Плеєри на сторінці не знайдено');
          return;
        }

        if (iframes.length === 1) {
          loadIframePlayer(item.title || movieTitle, iframes[0], item.url);
          return;
        }

        Lampa.Select.show({
          title: 'Вибір плеєра',
          items: iframes.map(function (src, i) {
            var host = '';
            try { host = new URL(src).hostname; } catch (e) { host = 'Плеєр #' + (i + 1); }
            return { title: host, subtitle: src, src: src };
          }),
          onSelect: function (picked) {
            loadIframePlayer(item.title || movieTitle, picked.src, item.url);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function (err) {
        Lampa.Noty.show(err);
      }
    );
  }

  function loadIframePlayer(title, iframeUrl, referer) {
    Lampa.Noty.show('Розбір потоку...');

    requestText(
      iframeUrl,
      { referer: referer },
      function (html) {
        var parsed = parsePlayerjs(html);
        if (!parsed || !parsed.items.length) {
          Lampa.Noty.show('Не вдалося знайти відео в плеєрі');
          return;
        }
        showEpisodesMenu(title, parsed.items);
      },
      function (err) {
        Lampa.Noty.show('Помилка плеєра: ' + err);
      }
    );
  }

  function showEpisodesMenu(movieTitle, items) {
    if (items.length === 1) {
      playEntry(movieTitle, items[0], items);
      return;
    }

    Lampa.Select.show({
      title: 'Серії / Озвучка',
      items: items.map(function (ep, idx) {
        return {
          title: ep.title,
          subtitle: ep.group,
          ep: ep,
          idx: idx
        };
      }),
      onSelect: function (picked) {
        playEntry(movieTitle, picked.ep, items, picked.idx);
      },
      onBack: function () {
        Lampa.Controller.toggle('full_start');
      }
    });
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

  function playEntry(movieTitle, ep, allItems, startIndex) {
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

  function openMenu(movie) {
    var query = movie.title || movie.name || movie.original_title || movie.original_name || '';

    Lampa.Select.show({
      title: PLUGIN_NAME + ' — ' + query,
      items: SOURCES.map(function (s) {
        return { title: s.title, subtitle: s.origin, source: s };
      }),
      onSelect: function (picked) {
        searchSource(query, picked.source, query);
      },
      onBack: function () {
        Lampa.Controller.toggle('full_start');
      }
    });
  }

  function startPlugin() {
    if (window.exclusive_ua_gh_ready) return;
    window.exclusive_ua_gh_ready = true;

    if (Lampa.Manifest && Lampa.Manifest.plugins) {
      Lampa.Manifest.plugins.push({
        type: 'video',
        version: PLUGIN_VERSION,
        name: PLUGIN_NAME,
        description: 'UAKino, UASerials, Eneyida, UAFlix для Lampa',
        component: 'exclusive_ua_gh'
      });
    }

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
          '<span>∑xcLusi√e</span>' +
        '</div>'
      );

      btn.on('hover:enter', function () {
        openMenu(movie);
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
