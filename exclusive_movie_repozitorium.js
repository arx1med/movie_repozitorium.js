(function () {
  'use strict';

  var PLUGIN_NAME = '∑ Інфо';
  var PLUGIN_FULL_NAME = '∑xcLusi√e — Де дивитись (GetShows)';
  var PLUGIN_VERSION = '3.0.0';

  // Якщо в lampa.mx публічні проксі ріжуть getshows.io, впиши свій Cloudflare Worker:
  // Наприклад: 'https://my-proxy.your-name.workers.dev/?url='
  var CUSTOM_WORKER = '';

  var PROXY_BUILDERS = [
    function (u) { return { url: 'https://corsproxy.io/?' + encodeURIComponent(u), json: false }; },
    function (u) { return { url: 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u), json: false }; },
    function (u) { return { url: 'https://api.allorigins.win/get?url=' + encodeURIComponent(u), json: true }; }
  ];

  function extractText(data, isJson) {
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
      queue.push({ url: CUSTOM_WORKER + encodeURIComponent(targetUrl), json: false });
    }
    PROXY_BUILDERS.forEach(function (fn) {
      queue.push(fn(targetUrl));
    });

    function next(i) {
      if (i >= queue.length) {
        onError('Не вдалося завантажити дані з GetShows (додай CUSTOM_WORKER)');
        return;
      }

      var step = queue[i];
      var done = false;
      var net = new Lampa.Reguest();
      net.timeout(12000);

      function ok(data) {
        if (done) return;
        var html = extractText(data, step.json);
        if (html && html.length > 200 && !/Just a moment|cf-browser-verification/i.test(html)) {
          done = true;
          onSuccess(html);
        } else {
          fail();
        }
      }

      function fail() {
        if (done) return;
        done = true;
        next(i + 1);
      }

      net.silent(step.url, ok, fail, false, { dataType: step.json ? 'json' : 'text' });
    }

    next(0);
  }

  function decodeHtml(str) {
    return String(str || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseWatchInfo(html) {
    var items = [];
    var seen = {};

    // 1. Шукаємо згадки відомих стрімінгів і якостей у HTML
    var knownServices = [
      'SWEET.TV', 'MEGOGO', 'Netflix', 'Apple TV', 'Amazon Prime', 'Prime Video',
      'Київстар ТБ', 'Kyivstar TV', 'Disney+', 'Max', 'HBO Max', 'Takflix',
      'Volia TV', 'YouTube', 'Google Play', 'Rakuten TV', 'Hulu', 'Peacock'
    ];

    knownServices.forEach(function (name) {
      var re = new RegExp(name.replace(/[+.]/g, '\\$&'), 'i');
      if (re.test(html) && !seen[name.toLowerCase()]) {
        seen[name.toLowerCase()] = true;
        items.push({
          title: name,
          subtitle: 'Доступно на платформі (перевір на GetShows)'
        });
      }
    });

    // 2. Шукаємо якості (4K, UHD, HDR, Full HD, 1080p, HD, SD)
    var qualities = [];
    ['4K', 'UHD', 'HDR', 'Dolby Vision', 'Full HD', '1080p', 'HD', 'SD'].forEach(function (q) {
      var qRe = new RegExp('\\b' + q.replace(/\s+/g, '\\s+') + '\\b', 'i');
      if (qRe.test(html)) qualities.push(q);
    });

    if (qualities.length) {
      items.unshift({
        title: 'Якість відео: ' + qualities.join(' • '),
        subtitle: 'Знайдені формати на сторінці'
      });
    }

    // 3. Якщо сторінка має <title>, додаємо для орієнтиру
    var titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    var pageTitle = titleMatch ? decodeHtml(titleMatch[1]) : '';

    return { pageTitle: pageTitle, items: items };
  }

  function openInfoModal(movie) {
    if (!movie || !movie.id) {
      Lampa.Noty.show('Не знайдено TMDB ID для цього фільму');
      return;
    }

    var isTv = movie.name || movie.first_air_date || movie.type === 'tv';
    var watchUrl = 'https://getshows.io/' + (isTv ? 'tv' : 'films') + '/' + movie.id + '/watch';
    var movieTitle = movie.title || movie.name || movie.original_title || 'Фільм';

    Lampa.Noty.show('Завантаження інфо з GetShows...');

    requestGet(
      watchUrl,
      function (html) {
        var parsed = parseWatchInfo(html);
        var list = parsed.items.slice();

        if (!list.length) {
          list.push({
            title: 'Платформи не знайдено автоматично',
            subtitle: 'Можна відкрити сторінку напряму'
          });
        }

        list.push({
          title: 'Відкрити сторінку на GetShows',
          subtitle: watchUrl,
          openUrl: watchUrl
        });

        Lampa.Select.show({
          title: '∑ ' + movieTitle + ' — Де дивитись',
          items: list,
          onSelect: function (picked) {
            if (picked.openUrl) {
              window.open(picked.openUrl, '_blank');
            }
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

  function startPlugin() {
    if (window.exclusive_info_ready) return;
    window.exclusive_info_ready = true;

    if (Lampa.Manifest && Lampa.Manifest.plugins) {
      Lampa.Manifest.plugins.push({
        type: 'other',
        version: PLUGIN_VERSION,
        name: PLUGIN_FULL_NAME,
        description: 'Показує якості відео та стрімінги (Sweet.TV, Megogo, Netflix та ін.)',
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

      // Кнопка з логотипом ∑ (перша літера твого ніку)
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
        openInfoModal(movie);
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
