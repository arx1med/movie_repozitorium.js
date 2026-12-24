(function () {
  'use strict';

  var PLUGIN_NAME = '∑xcLusi√e movie repozitorium';
  var PLUGIN_VERSION = '1.4.0';
  var ALLOW_BROWSER_FALLBACK = false;

  var SOURCES = [
    {
      id: 'uakino',
      title: 'UAKino',
      origin: 'https://uakino.best',
      searchUrl: function (q) {
        return 'https://uakino.best/ua/index.php?do=search&subaction=search&story=' + q;
      }
    },
    {
      id: 'uaserials',
      title: 'UASerials',
      origin: 'https://uaserials.com',
      searchUrl: function (q) {
        return 'https://uaserials.com/index.php?do=search&subaction=search&story=' + q;
      }
    },
    {
      id: 'eneyida',
      title: 'Eneyida',
      origin: 'https://eneyida.tv',
      searchUrl: function (q) {
        return 'https://eneyida.tv/index.php?do=search&subaction=search&story=' + q;
      }
    },
    {
      id: 'uafix',
      title: 'UAFix',
      origin: 'https://uafix.net',
      searchUrl: function (q) {
        return 'https://uafix.net/index.php?do=search&subaction=search&do=search&story=' + q;
      }
    }
  ];

  var PROXIES = [
    function (u) { return 'https://corsproxy.io/?' + encodeURIComponent(u); },
    function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
    function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); }
  ];

  function resolveUrl(url, baseUrl) {
    if (!url) return '';
    url = url.trim();
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (url.indexOf('http') === 0) return url;
    try {
      return new URL(url, baseUrl).toString();
    } catch (e) {
      return url;
    }
  }

  function fetchHtmlWithFallback(targetUrl, onSuccess, onError, proxyIndex) {
    proxyIndex = proxyIndex || 0;
    if (proxyIndex >= PROXIES.length) {
      onError('Усі проксі не відповіли або заблоковані');
      return;
    }

    var net = new Lampa.Reguest();
    var proxiedUrl = PROXIES[proxyIndex](targetUrl);

    net.silent(
      proxiedUrl,
      function (data) {
        if (typeof data === 'string' && data.length > 100 && !/Just a moment|cf-browser-verification/i.test(data)) {
          onSuccess(data);
        } else {
          fetchHtmlWithFallback(targetUrl, onSuccess, onError, proxyIndex + 1);
        }
      },
      function () {
        fetchHtmlWithFallback(targetUrl, onSuccess, onError, proxyIndex + 1);
      },
      false,
      { dataType: 'text' }
    );
  }

  function parseCards(html, origin) {
    var results = [];
    var seen = {};
    var re = /<a[^>]+href=["']([^"']*\/\d+-[^"']+\.html)["'][^>]*>([\s\S]*?)<\/a>/gi;
    var match;

    while ((match = re.exec(html)) !== null) {
      var href = resolveUrl(match[1], origin);
      if (!href || seen[href]) continue;

      var title = match[2]
        .replace(/<[^>]*>/g, ' ')
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();

      if (!title || title.length < 2) continue;

      seen[href] = true;
      results.push({
        title: title,
        url: href,
        origin: origin
      });

      if (results.length >= 20) break;
    }

    return results;
  }

  function extractSubtitles(html, baseUrl) {
    var subs = [];
    var seen = {};

    function addSub(url, label) {
      var full = resolveUrl(url, baseUrl);
      if (!full || seen[full]) return;
      seen[full] = true;
      subs.push({
        label: label || 'Субтитри',
        url: full
      });
    }

    var trackRe = /<track[^>]+src=["']([^"']+)["'][^>]*>/gi;
    var m;
    while ((m = trackRe.exec(html)) !== null) {
      var tag = m[0];
      var langMatch = tag.match(/(?:label|srclang)=["']([^"']+)["']/i);
      addSub(m[1], langMatch ? 'Субтитри: ' + langMatch[1] : 'Субтитри');
    }

    var subUrlRe = /(https?:\/\/[^\s"'<>]+?\.(?:vtt|srt)(?:\?[^\s"'<>]*)?)/gi;
    while ((m = subUrlRe.exec(html)) !== null) {
      addSub(m[1], 'Субтитри (.vtt/.srt)');
    }

    return subs;
  }

  function extractAudioVariants(html, baseUrl) {
    var variants = [];
    var seen = {};

    function addVariant(name, url) {
      var cleanName = (name || 'Озвучка').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      var fullUrl = url ? resolveUrl(url, baseUrl) : '';
      var key = cleanName + '|' + fullUrl;
      if (seen[key]) return;
      seen[key] = true;
      variants.push({
        title: cleanName,
        url: fullUrl
      });
    }

    // 1. Прямі потоки m3u8/mp4 з можливими підписами
    var mediaRe = /(https?:\/\/[^\s"'<>]+?\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?)/gi;
    var m;
    var idx = 1;
    while ((m = mediaRe.exec(html)) !== null) {
      addVariant('Потік #' + idx++, m[1]);
    }

    // 2. Перемикачі озвучок / доріжок у розмітці
    var voiceRe = /<(?:li|button|a|div)[^>]+(?:data-voice|data-translation|data-dub|data-audio|data-lang)=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:li|button|a|div)>/gi;
    while ((m = voiceRe.exec(html)) !== null) {
      var label = (m[2] || m[1]).trim();
      var dataSrc = m[0].match(/data-(?:src|url|file|link)=["']([^"']+)["']/i);
      addVariant('Аудіо: ' + label, dataSrc ? dataSrc[1] : '');
    }

    // 3. Iframe плеєри (ashdi, tortuga, zetvideo тощо)
    var iframeRe = /<iframe[^>]+src=["']([^"']+)["'][^>]*>/gi;
    var iIdx = 1;
    while ((m = iframeRe.exec(html)) !== null) {
      var src = m[1];
      if (/ashdi|tortuga|zetvideo|embed|player|hdvb|kodik|moonwalk|video/i.test(src)) {
        addVariant('Плеєр (iframe) #' + iIdx++, src);
      }
    }

    return variants;
  }

  function startLampaPlayer(title, streamUrl, audioLabel, subtitleItem) {
    var playlistItem = {
      title: audioLabel ? title + ' — ' + audioLabel : title,
      url: streamUrl
    };

    if (subtitleItem && subtitleItem.url) {
      playlistItem.subtitles = [
        {
          label: subtitleItem.label || 'Субтитри',
          url: subtitleItem.url
        }
      ];
    }

    Lampa.Player.play(playlistItem);
    Lampa.Player.playlist([playlistItem]);
  }

  function chooseSubtitleAndPlay(title, variant, subtitles) {
    var isDirect = /\.(m3u8|mp4)(\?|$)/i.test(variant.url);

    if (!isDirect) {
      Lampa.Noty.show('Цей варіант — iframe/сторінка, потрібен проксі-екстрактор для потоку');
      if (ALLOW_BROWSER_FALLBACK && variant.url) {
        window.open(variant.url, '_blank');
      }
      return;
    }

    if (!subtitles.length) {
      startLampaPlayer(title, variant.url, variant.title, null);
      return;
    }

    var items = [{ title: 'Без субтитрів', url: '' }].concat(
      subtitles.map(function (s) {
        return { title: s.label, subtitle: s.url, url: s.url };
      })
    );

    Lampa.Select.show({
      title: 'Вибір субтитрів',
      items: items,
      onSelect: function (pickedSub) {
        startLampaPlayer(title, variant.url, variant.title, pickedSub.url ? pickedSub : null);
      },
      onBack: function () {
        Lampa.Controller.toggle('full_start');
      }
    });
  }

  function openItemVariants(movieTitle, item) {
    Lampa.Noty.show('Завантажую озвучки та субтитри...');

    fetchHtmlWithFallback(
      item.url,
      function (html) {
        var variants = extractAudioVariants(html, item.url);
        var subtitles = extractSubtitles(html, item.url);

        var playable = variants.filter(function (v) {
          return /\.(m3u8|mp4)(\?|$)/i.test(v.url);
        });

        if (playable.length === 1 && !variants.some(function (v) { return /Аудіо:/i.test(v.title); })) {
          chooseSubtitleAndPlay(item.title || movieTitle, playable[0], subtitles);
          return;
        }

        if (!variants.length) {
          Lampa.Noty.show('Потоків або озвучок не знайдено (плеєр захищено)');
          return;
        }

        Lampa.Select.show({
          title: 'Озвучка / Джерело (' + (subtitles.length ? 'субтитри: ' + subtitles.length : 'без субтитрів') + ')',
          items: variants.map(function (v) {
            return {
              title: v.title,
              subtitle: v.url || 'Потрібен вибір/екстрактор потоку',
              variant: v
            };
          }),
          onSelect: function (picked) {
            if (!picked.variant.url) {
              Lampa.Noty.show('Для цієї озвучки не знайдено прямого посилання');
              return;
            }
            chooseSubtitleAndPlay(item.title || movieTitle, picked.variant, subtitles);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function (errMsg) {
        Lampa.Noty.show(errMsg || 'Помилка завантаження картки');
      }
    );
  }

  function searchSource(movieTitle, source, query) {
    var url = source.searchUrl(encodeURIComponent(query));
    Lampa.Noty.show('Пошук у ' + source.title + '...');

    fetchHtmlWithFallback(
      url,
      function (html) {
        var items = parseCards(html, source.origin);
        if (!items.length) {
          Lampa.Noty.show(source.title + ': нічого не знайдено');
          return;
        }

        Lampa.Select.show({
          title: source.title + ' — ' + query,
          items: items.map(function (i) {
            return {
              title: i.title,
              subtitle: i.url,
              item: i
            };
          }),
          onSelect: function (picked) {
            openItemVariants(movieTitle, picked.item);
          },
          onBack: function () {
            Lampa.Controller.toggle('full_start');
          }
        });
      },
      function (errMsg) {
        Lampa.Noty.show(source.title + ': ' + (errMsg || 'помилка запиту'));
      }
    );
  }

  function openMenu(movie) {
    var query = movie.title || movie.name || movie.original_title || movie.original_name || '';

    Lampa.Select.show({
      title: PLUGIN_NAME + ' — ' + query,
      items: SOURCES.map(function (s) {
        return {
          title: s.title,
          subtitle: s.origin,
          source: s
        };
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
        description: 'UAKino, UASerials, Eneyida, UAFix для Lampa',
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
