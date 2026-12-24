(function () {
  'use strict';

  var PLUGIN_NAME = '∑xcLusi√e movie repozitorium';
  var PLUGIN_VERSION = '1.2.0';
  var CORS_PROXY = 'https://corsproxy.io/?';

  function fetchHtml(targetUrl, onSuccess, onError) {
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

  function openExternal(url) {
    if (typeof Lampa.Platform !== 'undefined' && Lampa.Platform.is('android')) {
      window.open(url, '_system');
    } else {
      window.open(url, '_blank');
    }
  }

  function searchSite(siteName, searchUrl, origin, query) {
    Lampa.Noty.show('Пошук на ' + siteName + '...');

    fetchHtml(
      searchUrl,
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
              url: i.url
            };
          }),
          onSelect: function (picked) {
            openExternal(picked.url);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function () {
        Lampa.Noty.show('Помилка запиту до ' + siteName + ' (спробуй відкрити напряму)');
        openExternal(searchUrl);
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
          title: 'UAKino (парсер)',
          subtitle: 'Пошук карток усередині Lampa',
          action: 'parse',
          origin: 'https://uakino.me',
          url: 'https://uakino.me/index.php?do=search&subaction=search&story=' + q
        },
        {
          title: 'Eneyida (парсер)',
          subtitle: 'Пошук карток усередині Lampa',
          action: 'parse',
          origin: 'https://eneyida.tv',
          url: 'https://eneyida.tv/index.php?do=search&subaction=search&story=' + q
        },
        {
          title: 'UAFilms',
          subtitle: 'Прямий пошук на сайті',
          action: 'link',
          url: 'https://uafilms.tv/?s=' + q
        },
        {
          title: 'Unimay',
          subtitle: 'Аніме (прямий пошук)',
          action: 'link',
          url: 'https://unimay.media/?s=' + q
        }
      ],
      onSelect: function (item) {
        if (item.action === 'parse') {
          searchSite(item.title.replace(' (парсер)', ''), item.url, item.origin, query);
        } else {
          openExternal(item.url);
        }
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
        description: 'Парсер UA-джерел (UAKino, Eneyida, UAFilms, Unimay)',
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
          '<span>∑xcLusi√e UA</span>' +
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
