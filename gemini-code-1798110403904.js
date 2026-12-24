(function () {
  'use strict';

  var PLUGIN_NAME = '∑xcLusi√e movie repozitorium';
  var PLUGIN_VERSION = '1.0.0';

  function startPlugin() {
    if (window.exclusive_ua_plugin_ready) return;
    window.exclusive_ua_plugin_ready = true;

    // Реєстрація плагіна в списку розширень Lampa
    if (Lampa.Manifest && Lampa.Manifest.plugins) {
      Lampa.Manifest.plugins.push({
        type: 'video',
        version: PLUGIN_VERSION,
        name: PLUGIN_NAME,
        description: 'Швидкий пошук українського контенту (Eneyida, UAKino, UAFilms, Unimay)',
        component: 'exclusive_ua_sources'
      });
    }

    // Список українських джерел (за потреби тут легко змінити домени)
    var sources = [
      {
        title: 'Eneyida',
        subtitle: 'Фільми, серіали, мультфільми',
        url: function (query) {
          return 'https://eneyida.tv/index.php?do=search&subaction=search&story=' + encodeURIComponent(query);
        }
      },
      {
        title: 'UAKino',
        subtitle: 'Фільми та серіали українською',
        url: function (query) {
          return 'https://uakino.me/index.php?do=search&subaction=search&story=' + encodeURIComponent(query);
        }
      },
      {
        title: 'UAFilms',
        subtitle: 'Онлайн кінотеатр',
        url: function (query) {
          return 'https://uafilms.tv/?s=' + encodeURIComponent(query);
        }
      },
      {
        title: 'Unimay',
        subtitle: 'Аніме з українською озвучкою',
        url: function (query) {
          return 'https://unimay.media/?s=' + encodeURIComponent(query);
        }
      }
    ];

    // Відкриття меню вибору джерела
    function openSourceSelector(movie) {
      var query = movie.title || movie.name || movie.original_title || movie.original_name || '';

      var items = sources.map(function (src) {
        return {
          title: src.title,
          subtitle: src.subtitle,
          url: src.url(query)
        };
      });

      Lampa.Select.show({
        title: PLUGIN_NAME + ' — ' + query,
        items: items,
        onSelect: function (item) {
          if (typeof Lampa.Platform !== 'undefined' && Lampa.Platform.is('android')) {
            window.open(item.url, '_system');
          } else {
            window.open(item.url, '_blank');
          }
        },
        onBack: function () {
          Lampa.Controller.toggle('full_start');
        }
      });
    }

    // Додавання кнопки на картку фільму/серіалу/аніме
    Lampa.Listener.follow('full', function (e) {
      if (e.type !== 'complite') return;

      var movie = e.data && e.data.movie;
      if (!movie) return;

      var render = e.object.activity.render();
      var buttonsContainer = render.find('.full-start-new__buttons, .full-start__buttons');

      if (!buttonsContainer.length || buttonsContainer.find('.button--exclusive-ua').length) {
        return;
      }

      var btn = $(
        '<div class="full-start__button selector button--exclusive-ua">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
            '<circle cx="12" cy="12" r="10"></circle>' +
            '<polygon points="10 8 16 12 10 16 10 8" fill="currentColor"></polygon>' +
          '</svg>' +
          '<span>∑xcLusi√e UA</span>' +
        '</div>'
      );

      btn.on('hover:enter', function () {
        openSourceSelector(movie);
      });

      buttonsContainer.append(btn);
    });
  }

  // Запуск після готовності Lampa
  if (window.appready) {
    startPlugin();
  } else {
    Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') startPlugin();
    });
  }
})();