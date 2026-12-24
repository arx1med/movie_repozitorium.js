(function () {
  'use strict';

  var PLUGIN_NAME = '∑xcLusi√e movie repozitorium';
  var PLUGIN_VERSION = '1.3.1';
  var CORS_PROXY = 'https://corsproxy.io/?';
  var ALLOW_BROWSER_FALLBACK = false;

  function fetchHtml(targetUrl, referer, onSuccess, onError) {
    var net = new Lampa.Reguest();
    var proxiedUrl = CORS_PROXY + encodeURIComponent(targetUrl);

    net.silent(
      proxiedUrl,
      function (data) {
        if (typeof data === 'string' && data.length > 50) {
          onSuccess(data);
        } else {
          onError();
        }
      },
      onError,
      false,
      { dataType: 'text' }
    );
  }

  function parseDleCards(html, origin) {
    var results = [];
    var seen = {};
    var re = /<a[^>]+href=["'](https?:\/\/[^"']+\/\d+-[^"']+\.html)["'][^>]*>([\s\S]*?)<\/a>/gi;
    var match;

    while ((match = re.exec(html)) !== null) {
      var href = match[1];
      if (seen[href]) continue;

      var title = match[2]
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!title || title.length < 2) continue;

      seen[href] = true;
      results.push({
        title: title,
        url: href.indexOf('http') === 0 ? href : origin + href
      });

      if (results.length >= 15) break;
    }

    return results;
  }

  function extractStreams(html, baseUrl) {
    var streams = [];
    var seen = {};

    function addStream(url, title) {
      if (!url || seen[url]) return;
      if (url.indexOf('//') === 0) url = 'https:' + url;
      if (url.indexOf('http') !== 0 && baseUrl) {
        try {
          url = new URL(url, baseUrl).toString();
        } catch (e) {
          return;
        }
      }
      seen[url] = true;
      streams.push({ url: url, title: title });
    }

    // 1. Прямі плейлисти / відеофайли в HTML
    var mediaRe = /(https?:\/\/[^\s"'<>]+?\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?)/gi;
    var m;
    while ((m = mediaRe.exec(html)) !== null) {
      addStream(m[1], 'Прямий потік');
    }

    // 2. Плеєри в iframe
    var iframeRe = /<iframe[^>]+src=["']([^"']+)["']/gi;
    while ((m = iframeRe.exec(html)) !== null) {
      var src = m[1];
      if (/ashdi|tortuga|zetvideo|embed|player|hdvb|kodik|moonwalk|video/i.test(src)) {
        addStream(src, 'Iframe плеєр');
      }
    }

    return streams;
  }

  function playInLampa(title, streamUrl) {
    if (/\.(m3u8|mp4)(\?|$)/i.test(streamUrl)) {
      Lampa.Player.play({
        title: title,
        url: streamUrl
      });
      Lampa.Player.playlist([
        {
          title: title,
          url: streamUrl
        }
      ]);
      return true;
    }
    return false;
  }

  function openPageInPlayer(movieTitle, item) {
    Lampa.Noty.show('Шукаю відеопотік для Lampa...');

    fetchHtml(
      item.url,
      item.origin,
      function (html) {
        var streams = extractStreams(html, item.url);
        var direct = null;

        for (var i = 0; i < streams.length; i++) {
          if (/\.(m3u8|mp4)(\?|$)/i.test(streams[i].url)) {
            direct = streams[i];
            break;
          }
        }

        if (direct && playInLampa(item.title || movieTitle, direct.url)) {
          return;
        }

        if (streams.length) {
          Lampa.Select.show({
            title: 'Знайдені плеєри',
            items: streams.map(function (s, idx) {
              return {
                title: s.title + ' #' + (idx + 1),
                subtitle: s.url,
                url: s.url
              };
            }),
            onSelect: function (picked) {
              if (!playInLampa(item.title || movieTitle, picked.url)) {
                Lampa.Noty.show('Цей iframe не запускається напряму в плеєрі Lampa');
                if (ALLOW_BROWSER_FALLBACK) {
                  window.open(picked.url, '_blank');
                }
              }
            },
            onBack: function () {
              Lampa.Controller.toggle('full_start');
            }
          });
          return;
        }

        Lampa.Noty.show('Не вдалося дістати потік для плеєра Lampa');
      },
      function () {
        Lampa.Noty.show('Помилка завантаження сторінки через проксі');
      }
    );
  }

  function searchSite(movieTitle, siteName, searchUrl, origin, query) {
    Lampa.Noty.show('Пошук на ' + siteName + '...');

    fetchHtml(
      searchUrl,
      origin,
      function (html) {
        var items = parseDleCards(html, origin);

        if (!items.length) {
          Lampa.Noty.show(siteName + ': нічого не знайдено');
          return;
        }

        Lampa.Select.show({
          title: siteName + ' — ' + query,
          items: items.map(function (i) {
            return {
              title: i.title,
              subtitle: i.url,
              url: i.url,
              origin: origin
            };
          }),
          onSelect: function (picked) {
            openPageInPlayer(movieTitle, picked);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function () {
        Lampa.Noty.show('Помилка запиту до ' + siteName);
      }
    );
  }

  function openMenu(movie) {
    var query = movie.title || movie.name || movie.original_title || movie.original_name || '';
    var q = encodeURIComponent(query);

    Lampa.Select.show({
      title: PLUGIN_NAME + ' — ' + query,
      items: [
        {
          title: 'UAKino (плеєр Lampa)',
          subtitle: 'Пошук і спроба запуску потоку',
          origin: 'https://uakino.me',
          url: 'https://uakino.me/index.php?do=search&subaction=search&story=' + q
        },
        {
          title: 'Eneyida (плеєр Lampa)',
          subtitle: 'Пошук і спроба запуску потоку',
          origin: 'https://eneyida.tv',
          url: 'https://eneyida.tv/index.php?do=search&subaction=search&story=' + q
        }
      ],
      onSelect: function (item) {
        searchSite(query, item.title.replace(' (плеєр Lampa)', ''), item.url, item.origin, query);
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
        description: 'Парсер UA-джерел для плеєра Lampa',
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
