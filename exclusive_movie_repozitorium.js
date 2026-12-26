(function () {
  'use strict';

  var PLUGIN_NAME = '∑ Інфо';
  var PLUGIN_FULL_NAME = '∑xcLusi√e — Інфо та стрімінги';
  var PLUGIN_VERSION = '3.1.0';

  // Обов'язково для стабільного парсингу в lampa.mx: 'https://my-proxy.workers.dev/?url='
  var CUSTOM_WORKER = '';

  var PROXY_BUILDERS = [
    function (u) { return { url: 'https://corsproxy.io/?' + encodeURIComponent(u), json: false }; },
    function (u) { return { url: 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u), json: false }; },
    function (u) { return { url: 'https://api.allorigins.win/get?url=' + encodeURIComponent(u), json: true }; }
  ];

  var SERVICE_META = [
    { key: 'sweet', name: 'SWEET.TV', color: '#ff2e63' },
    { key: 'megogo', name: 'MEGOGO', color: '#5c46ff' },
    { key: 'netflix', name: 'Netflix', color: '#e50914' },
    { key: 'kyivstar', name: 'Київстар ТБ', color: '#00a8e8' },
    { key: 'takflix', name: 'Takflix', color: '#f5b700' },
    { key: 'apple', name: 'Apple TV', color: '#8e8e93' },
    { key: 'prime', name: 'Prime Video', color: '#00a8e1' },
    { key: 'disney', name: 'Disney+', color: '#113ccf' },
    { key: 'youtube', name: 'YouTube', color: '#ff0000' }
  ];

  function extractText(data, isJson) {
    if (!data) return '';
    if (typeof data === 'string') {
      if (isJson) {
        try {
          var p = JSON.parse(data);
          return p && p.contents ? String(p.contents) : '';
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
    if (CUSTOM_WORKER) queue.push({ url: CUSTOM_WORKER + encodeURIComponent(targetUrl), json: false });
    PROXY_BUILDERS.forEach(function (fn) { queue.push(fn(targetUrl)); });

    function next(i) {
      if (i >= queue.length) {
        onError('Не вдалося отримати відповідь від GetShows (перевір проксі або CUSTOM_WORKER)');
        return;
      }

      var step = queue[i];
      var done = false;
      var net = new Lampa.Reguest();
      net.timeout(6500);

      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        next(i + 1);
      }, 7000);

      function finishOk(html) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        onSuccess(html);
      }

      function finishFail() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        next(i + 1);
      }

      net.silent(
        step.url,
        function (data) {
          var html = extractText(data, step.json);
          if (html && html.length > 250 && !/Just a moment|cf-browser-verification|Attention Required/i.test(html)) {
            finishOk(html);
          } else {
            finishFail();
          }
        },
        finishFail,
        false,
        { dataType: step.json ? 'json' : 'text' }
      );
    }

    next(0);
  }

  function cleanText(s) {
    return String(s || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function uniqueList(arr) {
    var out = [];
    var seen = {};
    (arr || []).forEach(function (x) {
      var k = String(x || '').trim();
      if (!k) return;
      var low = k.toLowerCase();
      if (seen[low]) return;
      seen[low] = true;
      out.push(k);
    });
    return out;
  }

  function extractJsonBlobs(html) {
    var blobs = [];
    var nextRe = /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i;
    var m = html.match(nextRe);
    if (m && m[1]) blobs.push(m[1]);

    var ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    while ((m = ldRe.exec(html)) !== null) {
      if (m[1]) blobs.push(m[1]);
    }
    return blobs.join('\n');
  }

  function parseRichInfo(html, baseUrl) {
    var plain = cleanText(html);
    var blobs = extractJsonBlobs(html);
    var corpus = plain + ' ' + blobs;

    // Якість
    var qualities = [];
    ['4K', '2160p', 'UHD', 'HDR10', 'Dolby Vision', 'HDR', 'Full HD', '1080p', '720p', 'HD', 'SD'].forEach(function (q) {
      if (new RegExp('\\b' + q.replace(/\s+/g, '\\s+') + '\\b', 'i').test(corpus)) qualities.push(q);
    });

    // Аудіоканали
    var channels = [];
    ['7.1', '5.1', '2.0', 'Dolby Atmos', 'DTS', 'AC3'].forEach(function (ch) {
      if (new RegExp(ch.replace('.', '\\.'), 'i').test(corpus)) channels.push(ch);
    });

    // Тип озвучки
    var dubTypes = [];
    [
      { re: /дубляж|dub/i, label: 'Дубляж' },
      { re: /багатоголос/i, label: 'Багатоголосе' },
      { re: /двоголос/i, label: 'Двоголосе' },
      { re: /одноголос/i, label: 'Одноголосе' },
      { re: /оригінал|original/i, label: 'Оригінал' },
      { re: /субтитр/i, label: 'Субтитри' }
    ].forEach(function (d) {
      if (d.re.test(corpus)) dubTypes.push(d.label);
    });

    // Студії озвучення (евристика по відомих українських/міжнародних формулюваннях + згадках студій)
    var studios = [];
    var studioRe = /(?:студія|studio|постпродакшн|озвучення\s*[-–—:]?\s*)([А-ЯІЇЄҐA-Z][А-ЯІЇЄҐа-яіїєґA-Za-z0-9\s.'"&-]{2,36})/g;
    var sm;
    while ((sm = studioRe.exec(plain)) !== null) {
      studios.push(sm[1].trim());
      if (studios.length >= 6) break;
    }

    // Ціни / валюти
    var prices = [];
    var priceRe = /(?:₴|грн\.?|uah|\$|€)\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?(?:₴|грн\.?|uah|\$|€)/gi;
    var pm;
    while ((pm = priceRe.exec(plain)) !== null) {
      prices.push(pm[0].trim());
      if (prices.length >= 6) break;
    }

    // Логотипи + сервіси
    var services = [];
    var imgRe = /<img\b[^>]+(?:src|data-src)=["']([^"']+)["'][^>]*>/gi;
    var imgs = [];
    var im;
    while ((im = imgRe.exec(html)) !== null) {
      var src = im[1];
      if (/^\/\//.test(src)) src = 'https:' + src;
      else if (/^\//.test(src)) {
        try { src = new URL(src, baseUrl).toString(); } catch (e) {}
      }
      imgs.push(src);
    }

    SERVICE_META.forEach(function (meta) {
      var found = new RegExp(meta.key, 'i').test(corpus);
      if (!found) return;
      var logo = '';
      for (var i = 0; i < imgs.length; i++) {
        if (new RegExp(meta.key, 'i').test(imgs[i]) && /\.(png|jpg|jpeg|webp|svg)(\?|$)/i.test(imgs[i])) {
          logo = imgs[i];
          break;
        }
      }
      services.push({
        name: meta.name,
        color: meta.color,
        logo: logo
      });
    });

    return {
      qualities: uniqueList(qualities),
      channels: uniqueList(channels),
      dubTypes: uniqueList(dubTypes),
      studios: uniqueList(studios),
      prices: uniqueList(prices),
      services: services
    };
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderChips(list, emptyText) {
    if (!list || !list.length) return '<span style="opacity:.55">' + escapeHtml(emptyText) + '</span>';
    return list.map(function (item) {
      return '<span style="display:inline-block;padding:4px 10px;margin:3px 6px 3px 0;border-radius:8px;background:rgba(255,255,255,.1);font-size:14px;">' + escapeHtml(item) + '</span>';
    }).join('');
  }

  function renderServices(services) {
    if (!services || !services.length) {
      return '<div style="opacity:.65;font-size:14px;">Стрімінги не розпізнано в HTML (можливо, підвантажуються клієнтським JS).</div>';
    }
    return services.map(function (srv) {
      var badge = srv.logo
        ? '<img src="' + escapeHtml(srv.logo) + '" style="width:28px;height:28px;object-fit:contain;border-radius:6px;background:#fff;padding:2px;" onerror="this.style.display=\'none\'">'
        : '<span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;background:' + srv.color + ';color:#fff;font-weight:700;font-size:13px;">' + escapeHtml(srv.name.slice(0, 1)) + '</span>';
      return '<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;margin:6px 0;border-radius:10px;background:rgba(255,255,255,.06);">' +
        badge +
        '<span style="font-size:15px;font-weight:600;">' + escapeHtml(srv.name) + '</span>' +
      '</div>';
    }).join('');
  }

  function showInfoModal(title, watchUrl, info, errorText) {
    var bodyHtml = errorText
      ? '<div style="padding:14px;border-radius:10px;background:rgba(255,70,70,.14);margin-bottom:14px;font-size:14px;">' + escapeHtml(errorText) + '</div>'
      : (
        '<div style="font-size:14px;line-height:1.5;">' +
          '<div style="margin-bottom:12px;"><b>Стрімінги:</b>' + renderServices(info.services) + '</div>' +
          '<div style="margin-bottom:10px;"><b>Ціни / доступ:</b><br>' + renderChips(info.prices, 'Не вказано') + '</div>' +
          '<div style="margin-bottom:10px;"><b>Якість:</b><br>' + renderChips(info.qualities, 'Не вказано') + '</div>' +
          '<div style="margin-bottom:10px;"><b>Доріжки (канали):</b><br>' + renderChips(info.channels, 'Не вказано') + '</div>' +
          '<div style="margin-bottom:10px;"><b>Тип озвучки:</b><br>' + renderChips(info.dubTypes, 'Не вказано') + '</div>' +
          '<div style="margin-bottom:14px;"><b>Студія озвучення:</b><br>' + renderChips(info.studios, 'Не вказано') + '</div>' +
        '</div>'
      );

    bodyHtml += '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px;">' +
      '<a href="' + escapeHtml(watchUrl) + '" target="_blank" rel="noopener" style="display:inline-block;padding:10px 14px;border-radius:10px;background:#fff;color:#111;text-decoration:none;font-weight:600;font-size:14px;">Відкрити GetShows</a>' +
    '</div>';

    Lampa.Modal.open({
      title: '∑ ' + title,
      size: 'medium',
      html: $('<div style="padding:6px 2px;">' + bodyHtml + '</div>'),
      onBack: function () {
        Lampa.Modal.close();
        Lampa.Controller.toggle('full_start');
      }
    });
  }

  function openInfo(movie) {
    if (!movie || !movie.id) {
      Lampa.Noty.show('Немає TMDB ID картки');
      return;
    }

    var isTv = !!(movie.name || movie.first_air_date || movie.number_of_seasons || movie.type === 'tv');
    var watchUrl = 'https://getshows.io/' + (isTv ? 'tv' : 'films') + '/' + movie.id + '/watch';
    var title = movie.title || movie.name || movie.original_title || 'Картка';

    Lampa.Noty.show('Завантаження інфо з GetShows...');

    requestGet(
      watchUrl,
      function (html) {
        var info = parseRichInfo(html, watchUrl);
        showInfoModal(title, watchUrl, info, '');
      },
      function (err) {
        showInfoModal(title, watchUrl, null, err);
      }
    );
  }

  function startPlugin() {
    if (window.exclusive_info_ready) return;
    window.exclusive_info_ready = true;

    if (Lampa.Manifest && Lampa.Manifest.plugins) {
      Lampa.Manifest.plugins.push({
        type: 'other',
        version: PLUGIN_VERSION,
        name: PLUGIN_FULL_NAME,
        description: 'Інфо про стрімінги, ціни, якість, канали 2.0/5.1 та озвучку',
        component: 'exclusive_info'
      });
    }

    Lampa.Listener.follow('full', function (e) {
      if (e.type !== 'complite' && e.type !== 'complete') return;
      var movie = e.data && e.data.movie;
      if (!movie || !e.object || !e.object.activity) return;

      var render = e.object.activity.render();
      var container = render.find('.full-start-new__buttons, .full-start__buttons');
      if (!container.length || container.find('.button--exclusive-info').length) return;

      var btn = $(
        '<div class="full-start__button selector button--exclusive-info">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
            '<rect x="2" y="2" width="20" height="20" rx="5"></rect>' +
            '<text x="12" y="16.5" text-anchor="middle" font-size="13" font-weight="bold" fill="currentColor" stroke="none">∑</text>' +
          '</svg>' +
          '<span>' + PLUGIN_NAME + '</span>' +
        '</div>'
      );

      btn.on('hover:enter', function () {
        openInfo(movie);
      });

      container.append(btn);
    });
  }

  if (window.appready) {
    startPlugin();
  } else if (window.Lampa && Lampa.Listener) {
    Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') startPlugin();
    });
  }
})();
