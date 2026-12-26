(function e(t,n,r){function s(o,u){if(!n[o]){if(!t[o]){var a=typeof require=="function"&&require;if(!u&&a)return a(o,!0);if(i)return i(o,!0);var f=new Error("Cannot find module '"+o+"'");throw f.code="MODULE_NOT_FOUND",f}var l=n[o]={exports:{}};t[o][0].call(l.exports,function(e){var n=t[o][1][e];return s(n?n:e)},l,l.exports,e,t,n,r)}return n[o].exports}var i=typeof require=="function"&&require;for(var o=0;o<r.length;o++)s(r[o]);return s})({"1":[function(require,module,exports){
"use strict";



var polyfills = require('../common/utils/polyfills');
polyfills.array();
polyfills.object();
polyfills.canvas();

var SiteArrayBuilder = require('../common/utils/site-array-builder');

var merge = require('merge');

var utils = require('./lib/utils');

var chrome = require('../common/factory/chrome-factory')();
var urlUtils = require('../common/utils/url-utils');
var arrayUtils = require('../common/utils/array');
var extensions = require('./lib/extensions');
var extensionIds = require('./../common/constants/extension-ids');
var defaultSites = require('./lib/default-sites');
var historyService = require('./lib/history');
var favorites = require('./lib/favorites');
var persistenceService = require('./lib/persistence');
var recommendations = require('./lib/recommendations');
var presets = require('./lib/presets');
var widgets = require('./lib/widgets');

var tileInfoService = require('./lib/tile-info-service');
var tilesJsonService = require('./lib/json-services/tiles-json-service');
var themesJsonService = require('./lib/json-services/themes-json-service');
var presetsJsonService = require('./lib/json-services/presets-json-service');
var notifications = require('./lib/notifications');
var boardsService = require('./lib/boards');
var userMetaCache = require('./lib/cache/meta-cache');
var userImagesCache = require('./lib/cache/image-cache');
var userFaviconsCache = require('./lib/cache/favicon-cache');
var sharingTempCache = require('./lib/cache/sharing-temp-cache');

var recommendedSitesService = require('./lib/recommended-sites');
var importedFromVbSites = require('./lib/vb-imported-sites');
var metricService = { send: function() { return Promise.resolve(null); }, addBeforeSendHandler: function() { } }; // analytics removed
var hintsService = require('./lib/hints');
var promoService = require('./lib/promo-service');
var strings = require('../common/utils/strings');

var asyncForEach = require('../common/utils/async-foreach');
var customImageService = require('./lib/tile-info-services/custom-image');
var promoImageService = require('./lib/tile-info-services/promo-image');
var userMetaService = require('./lib/tile-info-services/meta');

var addShowcaseService = require('./lib/json-services/add-showcase-json-service');
var gamesShowcaseService = require('./lib/json-services/games-showcase-json-service');
var gamesWidgetJsonService = require('./lib/json-services/games-widget-json-service');


var lclStorage = require('../common/factory/localstorage-factory')();

var tileConstants = require('../common/models/tile-constants');
var specificValues = require('./../common/services/specific-values-service');
var tilesModes = require('./../common/constants/tiles-modes');

var FIRST_LAUNCH_KEY = 'first_launch';
var FIRST_OPEN_KEY = 'first_open';
var ALGORITHM_KEY = 'algorithm';
var SITES_TO_BOARDS_KEY = 'sites_to_boards';
var CHECKED_FOR_DUPLICATES_KEY = 'checked_for_duplicates';

var MINIMUM = tileConstants.MAX_TILES_COUNT;
var MAXIMUM = tileConstants.ABSOLUTELY_MAX_TILES_COUNT;
var INITIAL_BOARDS_COUNT = 2;

var EXCLUDED_HOSTNAMES = [ 'ad.mail.ru', 'r.mail.ru' ];

var MOCK_SENDER_ID = -2;

// In-page backend: the former background page now runs inside the new tab page itself
// (Manifest V3 has no persistent background pages). Requests from the UI are dispatched
// directly; change notifications are delivered locally and broadcast to other open tabs.
var backend = window.__ntpBackend = window.__ntpBackend || { listeners: [ ] };

function addClientSideListener(callback) {
    backend.handler = callback;
}

function getDefaultSites() {
    return defaultSites.load();
}

function getTopSites() {
    return historyService.getTopSites();
}

function getFavorites() {
    return favorites.getFavorites();
}

function getBrowserHistory(options) {
    return historyService.search(options);
}

function getBrowserHistoryForLastMonth() {
    return historyService.getHistoryForLastMonth().then(function(history) {
        return new SiteArrayBuilder().setSource(history).extractUniqueDomains().build();
    });
}

function buildInitialTilesUsingFirstAlgorithm(defaultSiteList, history, extensionList, visualBookmarks, sharedSites, recommendedSites) {
    var builder = new SiteArrayBuilder();

    return builder
        .setSource(history)
        .extractUniqueDomains()
        .filterHostnames(EXCLUDED_HOSTNAMES) // Exclude widgets
        .filter(function(site) { // Exclude chrome extension pages (???)
            return site.url.indexOf('chrome-extension://') === -1;
        })
        .filter(function(site) {
            var siteHostname = urlUtils.getHostname(site.url);

            var index = recommendedSites.findIndex(function(recommendedSite) {
                return siteHostname === urlUtils.getHostname(recommendedSite.url);
            });

            return index > -1;
        })
        .filterSiteList(visualBookmarks)
        .prepend(visualBookmarks)
        .filterSiteList(sharedSites)
        .prepend(sharedSites)
        .filterSiteList([ { url: 'http://mail.ru' }, { url: 'http://travel.mail.ru' }, { url: 'https://money.mail.ru' } ]) // remove mail.ru, money and travel from visual bookmarks
        .prepend(extensionList)
        .selectFirst(MAXIMUM)
        .if(builder.length < MAXIMUM)
            .filterSiteList(defaultSiteList)
            .append(defaultSiteList)
            .selectFirst(MAXIMUM)
        .endIf()
        .build();
}

function buildInitialTilesUsingSecondAlgorithm(defaultSiteList, history, extensionList, visualBookmarks, sharedSites) {
    var builder = new SiteArrayBuilder();

    return builder
        .setSource(history)
        //.selectFirst(10)
        .filterHostnames(EXCLUDED_HOSTNAMES) // Exclude widgets
        .filter(function(site) { // Exclude chrome extension pages (???)
            return site.url.indexOf('chrome-extension://') === -1;
        })
        .filterSiteList(visualBookmarks)
        .prepend(visualBookmarks)
        .filterSiteList(sharedSites)
        .prepend(sharedSites)
        .filterSiteList([ { url: 'http://mail.ru' }, { url: 'http://travel.mail.ru' }, { url: 'https://money.mail.ru' } ]) // remove mail.ru, money and travel from visual bookmarks
        .prepend(extensionList)
        .selectFirst(MAXIMUM)
        .if(builder.length < MAXIMUM)
        .filterSiteList(defaultSiteList)
        .append(defaultSiteList)
        .selectFirst(MAXIMUM)
        .endIf()
        .build();
}

function buildInitialTiles() {
    return Promise.all([
        getDefaultSites(),
        getTopSites(),
        extensions.getPredefinedExtensionsList(),
        getImportedFromVbSites(),
        getSharedSites(),
        getRecommendedSites(),
        getBrowserHistoryForLastMonth()
    ]).then(function(results) {
        var defaultSiteList = results[0] || [],
            topSites = results[1] || [],
            extensionList = results[2] || [],
            visualBookmarks = results[3] || [],
            sharedSites = results[4] || [],
            recommendedSites = results[5] || [],
            history = results[6] || [];

        var algorithm = 1;
        var noHistory = history.length === 0;

        addMetricAlgorithmParam(algorithm);

        var initialTiles = buildInitialTilesUsingSecondAlgorithm(defaultSiteList, topSites, extensionList, visualBookmarks, sharedSites, recommendedSites);


        return {
            data: initialTiles,
            algorithm: algorithm,
            noHistory: noHistory
        };
    });
}

function buildInitialTilesUsingPreset(presetsBoards) {
    presetsBoards.forEach(function(presetBoard) {
        presetBoard.tiles = presetBoard.tiles.slice(0, MAXIMUM);
    });
    
    return {
        data: presetsBoards,
        algorithm: 'preset'
    };
}

function recalculatePopularSites() {
    return presets.getMatchedPresetsWithNotAppliedTiles().then(function(presetsList) {
        if (presetsList.length === 0) {
            return buildInitialTiles();
        }

        return presets.getPresetsBoards(presetsList)
            .then(buildInitialTilesUsingPreset)
            .then(function(result) {
                return presets.markPresetsTilesApplied().then(function() {
                    return result;
                });
            });
    })
    .then(function(result) {
        sharingTempCache.clear();
        return result;
    })
    .catch(function(err) {
        void 0;
    });
}

function addMetricAlgorithmParam(algorithm) {
    var createHandler = function(algorithm) {
        return function(data) {
            data.algorithm = algorithm;
        };
    };

    metricService.addBeforeSendHandler(createHandler(algorithm));
}

function addMetricDistributionParams() {
    return distributionService.getExtensionData().then(function(extData) {
        metricService.addBeforeSendHandler(function(data) {
            data.variation = extData.fr;
            data.product_id = extData.product_id;
        });
    });
}

function checkFirstLaunch() {
    return persistenceService.load(FIRST_LAUNCH_KEY).then(function(data) {
        return (!data.hasOwnProperty(FIRST_LAUNCH_KEY) || data[FIRST_LAUNCH_KEY] === true);
    });
}

function checkFirstOpening() {
    return persistenceService.load(FIRST_OPEN_KEY).then(function(data) {
        return (!data.hasOwnProperty(FIRST_OPEN_KEY) || data[FIRST_OPEN_KEY] === true);
    });
}

function notify(message) {
    backend.listeners.forEach(function(listener) {
        try { listener(message); } catch (err) { }
    });
    try {
        var p = chrome.runtime.sendMessage(message);
        if (p && p.catch) { p.catch(function() { }); }
    } catch (err) { }
}

function saveFirstLaunch() {
    return persistenceService.save(FIRST_LAUNCH_KEY, false);
}

function saveAlgorithm(value) {
    return persistenceService.save(ALGORITHM_KEY, value);
}

function saveUpgradeToBoards() {
    return persistenceService.save(SITES_TO_BOARDS_KEY, true);
}

function initBoardsWithTiles(value, boardsCount) {
    return boardsService.initWithTiles(value, boardsCount || INITIAL_BOARDS_COUNT).then(saveUpgradeToBoards);
}

function initBoardsWithBoards(value) {
    return boardsService.initWithBoards(value).then(saveUpgradeToBoards);
}

function saveHints(value) {
    void 0;
    return persistenceService.save('hints', value);
}

function getAlgorithm() {
    return persistenceService.load(ALGORITHM_KEY).then(function(data) {
        return data.algorithm;
    });
}

function saveFirstOpening() {
    return persistenceService.save(FIRST_OPEN_KEY, false);
}

function decorateWithMeta(tiles) {
    var queue = [ ];

    tiles.forEach(function(site) {
        queue.push(Promise.all([
            userMetaService.has(site.url),
            customImageService.hasCached(site.url)
        ]));
    });

    return Promise.all(queue).then(function(results) {
        void 0;
        return new Promise(function(resolve) {
            function callback(item, index, next) {
                var hasMeta = item[0];
                var hasImage = item[1];

                var currentSite = tiles[index];

                if (!hasMeta || !hasImage) {
                    return next();
                }

                Promise.all([
                    userMetaService.get(currentSite.url),
                    customImageService.load(currentSite.url)
                ]).then(function(results) {
                    var meta = results[0];
                    var image = results[1];

                    currentSite.meta = merge({ image: image.dataUrl }, meta);
                    next();
                }).catch(function() {
                    next();
                });
            }

            function done() {
                resolve(tiles);
            }

            asyncForEach(results, callback, done);
        });
    });
}

function loadBoards() {
    return getPopularSites();
}

function getBoardsFromPresetsAndPrepend(presetsList, boards, reverse) {
    return presets.getPresetsBoards(presetsList).then(function(presetBoards) {
        const presetsIsNotEmpty = presetBoards.length > 0;
        let updatedBoards;
        let newActiveBoardIndex;

        if (reverse) {
            updatedBoards = boards.concat(presetBoards);

            if (presetsIsNotEmpty) {
                newActiveBoardIndex = updatedBoards.length - 1;
            }
        } else {
            updatedBoards = presetBoards.concat(boards);

            if (presetsIsNotEmpty) {
                newActiveBoardIndex = 0;
            }
        }

        const operations = [
            presets.markPresetsTilesApplied(),
            boardsService.saveBoards(updatedBoards)
        ];

        if (newActiveBoardIndex) {
            const settingsOperation = boardsService.saveSettings({ activeBoardIndex: newActiveBoardIndex });
            operations.push(settingsOperation);
        }

        return Promise.all(operations).then(function() {  // https://jira.mail.ru/browse/AMIGO-5241 Need to update tiles on all opened NTPs after preset was applied
            notify({ type: 'preset_tiles_applied', originatorId: 'presets' });
        }).then(function() {
            return updatedBoards;
        });
    });
}

function getUserTiles() {
    return checkFirstLaunch()
        .then(function(isFirst) {
            if (!isFirst) {
                return Promise.all([
                    updateTilesJsonIfNeeded(),
                    updatePresetsJsonIfNeeded()
                ])
                .then(loadBoards)
                .then(function(boards) {
                    return presets.getMatchedPresetsWithNotAppliedTiles().then(function(presetsList) {
                        if (presetsList.length === 0) {
                            return boards;
                        }

                        return getBoardsFromPresetsAndPrepend(presetsList, boards);
                    });
                });
            }

            return updatePresetsJsonIfNeeded()
                .then(recalculatePopularSites)
                .then(function(result) {
                    var saveFn;
                    var tilesList;
                    var prePromise;

                    if (result.algorithm === 'preset') {
                        var presetsBoards = result.data;
                        saveFn = initBoardsWithBoards;
                        tilesList = presetsBoards.reduce(function(tiles, board) {
                            return tiles.concat(board.tiles);
                        }, []);

                        // TODO - режимы и соотвественно определение нужного режима при установке с пресетом отложены до лучших времен
                        prePromise = Promise.resolve(); //boardsService.saveSettings({ mode: calculateModeForBoards(presetsBoards) });
                    } else {
                        saveFn = initBoardsWithTiles;
                        tilesList = result.data;
                        prePromise = Promise.resolve();
                    }

                    return prePromise.then(function() {
                        return Promise.all([
                            saveFn(result.data),
                            saveAlgorithm(result.algorithm)
                        ]);
                    }).then(function () {
                        return addMetricAlgorithmParam(result.algorithm);
                    }).then(function () {
                        return sendMetric('first_launch', [tilesList.length, result.noHistory ? 'no' : 'yes', tilesList.map(function (i) {
                            return i.url || i.title;
                        })]);
                    });
                })
                .then(saveFirstLaunch)
                .then(loadBoards);
        });
}

function getRecommendedSites() {
    return tilesJsonService.getAll();
}

function getHints() {
    return persistenceService.load('hints');
}

function getImportedFromVbSites() {
    return importedFromVbSites.load();
}

function getSharedSites() {
    return sharingTempCache.getAll();
}

function savePopularSites(value) {
    return boardsService.saveBoards(value);
}

function getCustomTileData(name) {
    return persistenceService.load(name);
}

function updateCustomTileData(name, newData) {
    return persistenceService.load(name).then(function(oldData) {
        var result;
        if (oldData[name] !== undefined && oldData[name].version === newData.version) {
            result = merge(true, oldData[name], newData);
        } else {
            result = newData;
        }

        void 0;
        void 0;
        void 0;
        void 0;
        void 0;
        return persistenceService.save(name, result);
    });
}

function updateTilesJsonIfNeeded() {
    return tilesJsonService.updateIfNeeded();
}

function updateThemesJsonIfNeeded() {
    return themesJsonService.updateIfNeeded();
}

function updatePresetsJsonIfNeeded() {
    return presetsJsonService.updateIfNeeded();
}

function getMetaForHostname(hostname) {
    return tileInfoService.getInfo(hostname);
}

function saveMetaForPromo(meta) {
    void 0;

    return promoImageService.save(meta.url, {
        title: meta.title,
        image: meta.imageUrl,
        url: meta.url
    });
}

function checkCacheVersion() {
    var version = chrome.runtime.getManifest().version;

    return persistenceService.load('version').then(function(data) {
        if (!data.version || data.version !== version) {
            return persistenceService.save('version', version);
        }
    });
}

function sendMetric(metric, params) {
    return metricService.send(metric, params);
}

function hidePromo(id) {
    return promoService.hide(id);
}

function isPromoHidden(id) {
    return promoService.isHidden(id);
}

function getBoardsData() {
    return getUserTiles().then(function(tiles) {
        // Первая сборка сохраняла магазин расширений с испорченным адресом.
        (tiles || []).forEach(function(board) {
            ((board && board.tiles) || []).forEach(function(tile) {
                if (/^https?:\/\/chrome\.9oo91e\.qjz9zk\//.test(tile.url || '')) {
                    tile.url = 'https://chromewebstore.google.com/';
                    tile.hostname = 'chromewebstore.google.com';
                    tile.isDomain = true;
                    delete tile.meta;
                }
            });
        });
        return boardsService.getSettings().then(function(settings) {
            return {
                boards: tiles,
                settings: settings
            };
        });
    });
}

function notifyIfThemePrepended(originatorId) {
    return function(data) {
        if (data.prepended) {
            notify({ type: 'custom_theme_applied', originatorId });
        }
        return data;
    };
}

function extractDataProp(updatedData) {
    return updatedData.data;
}

function applyPresetTheme(allThemes) {
    return presets.getMatchedPresetsWithNotAppliedTheme().then(function(presetsList) {
        if (presetsList.length === 0) {
            return allThemes;
        }
        return createThirdPartyThemeAndPrepend(presets.getPresetsTheme.bind(presets, presetsList), allThemes)
            .then(utils.proxyPromiseResult(presets.markPresetsThemeApplied.bind(presets)))
            .then(notifyIfThemePrepended('presets'))
            .then(extractDataProp);
    });
}


function createThirdPartyThemeAndPrepend(strategyFn, allThemes) {
    return strategyFn()
        .then(function(theme) {
            if (!theme) {
                return { prepended: false, data: allThemes };
            }
            theme.hidden = false;
            return themesJsonService.setCustomTheme(theme.fullImage, theme)
                .then(themesJsonService.getThemesData.bind(themesJsonService))
                .then(function(data) {
                    return { prepended: true, data: data };
                });
        });
}

function getThemes() {
    return updateThemesJsonIfNeeded()
        .then(function() {
            return themesJsonService.getThemesData();
        })
        .then(applyPresetTheme)
        ;
}

function applyPreset(presetId) {
    const themePromise = themesJsonService.getThemesData().then(data => {
        return createThirdPartyThemeAndPrepend(presets.getPresetsTheme.bind(presets, [presetId]), data)
            .then(notifyIfThemePrepended('preset'));
    });

    const boardsPromise = loadBoards().then(boards => {
        return getBoardsFromPresetsAndPrepend([presetId], boards, true);
    });

    return Promise.all([ themePromise, boardsPromise ]).then(() => {
        presets.saveHistory([presetId]);
    });
}

function openNewTabWithPresetDialog(presetId) {
    return new Promise(function(resolve) {
        setTimeout(function() {
            chrome.tabs.update(null, { url: `chrome://newtab/#?presetid=${presetId}` }, function () {
                var success = true;

                if (chrome.runtime.lastError) {
                    success = false;
                }

                resolve({ success: success });
            });
        }, 100); // give browser a little time to start loading landing before redirect to prevent rendering issues
    });
}

function getShowcase(type) {
    var service = type === 'games' ? gamesShowcaseService : addShowcaseService;

    return service.updateIfNeeded().then(function() {
        return service.getShowcase();
    });
}

function getGamesWidget() {
    return gamesWidgetJsonService.updateIfNeeded().then(function() {
        return gamesWidgetJsonService.getWidget();
    });
}

function checkOnboardingIsRequired() {
    return Promise.all([
        checkFirstOpening(),
        presets.getHistory()
    ]).then(data => {
        const isFirstOpening = data[0];
        const presetsHistory = data[1];

        if (isFirstOpening) {
            saveFirstOpening();
        }

        // onboarding is required only if it's first opening and ntp installed without preset
        return isFirstOpening && presetsHistory.length === 0;
    });
}

function createMessageListener() {
    addClientSideListener(function(request, sender, sendResponse) {
        sendResponse = request.noReply ? function() { } : sendResponse;

        switch (request.type) {
            case 'get_boards':
                getBoardsData().then(sendResponse);
                break;
            case 'save_boards':
                savePopularSites(request.boards).then(function(data) {
                    if (!request.silently) {
                        notify({type: 'tiles_saved', originatorId: sender.tab.id});
                    }

                    sendResponse(data);
                });
                break;
            case 'save_boards_settings':
                boardsService.saveSettings(request.settings).then(function(data) {
                    if (!request.silently) {
                        notify({type: 'tiles_saved', originatorId: sender.tab.id});
                    }
                    return sendResponse(data);
                });
                break;
            case 'get_meta':
                getMetaForHostname(request.hostname).then(sendResponse).catch(sendResponse);
                break;
            case 'save_meta_for_promo':
                saveMetaForPromo(request.meta).then(sendResponse).catch(sendResponse);
                break;
            case 'top_sites':
                getTopSites().then(sendResponse);
                break;
            case 'history':
                getBrowserHistoryForLastMonth().then(sendResponse);
                break;
            case 'get_recommended_sites':
                getRecommendedSites().then(sendResponse);
                break;
            case 'widgets':
                extensions.getAllExtensionsList().then(sendResponse);
                break;
            case 'favorites':
                getFavorites().then(sendResponse);
                break;
            case 'get_all_recommendations':
                recommendations.getSites().then(sendResponse);
                break;
            case 'check_onboarding_is_required':
                checkOnboardingIsRequired().then(sendResponse);
                break;
            case 'send_metric':
                sendResponse(null); // metrics removed
                break;
            case 'get_custom_tile_data':
                getCustomTileData(request.name).then(sendResponse);
                break;
            case 'update_custom_tile_data':
                updateCustomTileData(request.name, request.data).then(sendResponse);
                break;
            case 'get_hints':
                getHints().then(sendResponse);
                break;
            case 'save_hints':
                saveHints(request.hints).then(sendResponse);
                break;
            case 'get_themes':
                getThemes().then(sendResponse);
                break;
            case 'add_theme':
                themesJsonService.setCustomTheme(null, request.theme, request.notActive).then(function() {
                    notify({ type: 'themes_updated', originatorId: -2 });

                    sendResponse();
                });
                break;
            case 'remove_theme':
                themesJsonService.removeCustomTheme(request.themeName).then(function() {
                    notify({ type: 'themes_updated', originatorId: -2 });

                    sendResponse();
                });
                break;
            case 'save_themes_settings':
                themesJsonService.saveThemesData(request.themesData).then(function() {
                    if (!request.themesData.settings.random) {
                        notify({type: 'themes_updated', originatorId: sender.tab.id});
                    }

                    sendResponse();
                });
                break;
            case 'add_theme_local_image':
                themesJsonService.addLocalImageToSettings(request.themeName, request.imageUrl).then(sendResponse);
                break;
            case 'check_has_mail_checker_app':
                sendResponse(true);
                break;
            case 'hide_promo':
                hidePromo(request.bannerId).then(sendResponse);
                break;
            case 'is_promo_hidden':
                isPromoHidden(request.bannerId).then(sendResponse);
                break;
            case 'check_has_mail_checker':
                sendResponse(true);
                break;
            case 'checker_get_info':
                // почта проверяется в фоне (mail/background.js), плитке отдаётся адрес и число писем
                chrome.runtime.sendMessage({ target: 'mail', q: 'tile' }).then(function(data) {
                    notify({ type: 'email_info', originatorId: -5, data: data || {} });
                }).catch(function() { });
                sendResponse(null);
                break;
            case 'checker_attach':
                sendResponse(null);
                break;
            case 'checker_detach':
                sendResponse(null);
                break;
            case 'checker_open_settings':
                chrome.tabs.create({ url: chrome.runtime.getURL('settings/index.html#mail') });
                sendResponse(null);
                break;
            case 'get_data_for_social_tile':
                void 0;
                sendResponse(null);
                break;
            case 'get_social_records':
                sendResponse([]);
                break;
            case 'get_notifications':
                notifications.getData().then(sendResponse);
                break;
            case 'save_notifications':
                notifications.saveData(request.notifications).then(sendResponse);
                break;
            case 'get_preset_info':
                presets.getPresetsInfo([request.presetId]).then(function(infoArr) {
                    return infoArr[0];
                }).then(sendResponse);
                break;
            case 'get_presets_data':
                presets.getPresetsData().then(sendResponse);
                break;
            case 'apply_preset':
                applyPreset(request.presetId).then(() => {
                    notify({ type: 'preset_applied', originatorId: MOCK_SENDER_ID });
                    sendResponse();
                });
                break;
            case 'mark_presets_visited':
                presetsJsonService.resetUpdates().then(sendResponse);
                break;
            case 'get_showcase':
                getShowcase(request.showcase).then(sendResponse);
                break;
            case 'get_games_widget':
                getGamesWidget().then(sendResponse);
                break;
            case 'get_promo_contexts':
                presets.getPromoContexts().then(sendResponse);
                break;
            case 'get_specific_values':
                specificValues.getAll().then(sendResponse);
                break;
            // Кнопка «Добавить сайт в Пульт» в адресной строке (Firefox)
            case 'check_site':
                checkIfSiteAlreadyAdded(request.url).then(sendResponse).catch(function() { sendResponse(null); });
                break;
            case 'add_site':
                addSite(request.url, request.source).then(function() { sendResponse(true); }).catch(function() { sendResponse(false); });
                break;
            case 'remove_site':
                removeSite(request.url).then(function() { sendResponse(true); }).catch(function() { sendResponse(false); });
                break;
            default:
                return false;
        }

        return request.noReply ? false : true;
    });
}

function checkIfAlreadyUpgradedToBoards() {
    return persistenceService.load(SITES_TO_BOARDS_KEY).then(function(data) {
        return data.hasOwnProperty(SITES_TO_BOARDS_KEY) && data[SITES_TO_BOARDS_KEY] === true;
    });
}

function eliminateDuplicateTileIds() {
    return persistenceService.load(CHECKED_FOR_DUPLICATES_KEY)
        .then(data => {
            if (data[CHECKED_FOR_DUPLICATES_KEY] === true) {
                return true;
            }
            return boardsService.eliminateDuplicateIds().then(() => {
                return persistenceService.save(CHECKED_FOR_DUPLICATES_KEY, true);
            });
        });
}

function getPopularSites() {
    return checkIfAlreadyUpgradedToBoards().then(function(isUpgraded) {
        if (!isUpgraded) {
            return persistenceService.load('sites').then(function(data) {
                void 0;
                return initBoardsWithTiles(data.sites, 1)
                    .then(function() {
                        persistenceService.remove('sites');
                    });
            });
        }
    }).then(function() {
        return eliminateDuplicateTileIds().then(() => boardsService.getBoards());
    });
}

function getMaxTilesCount() {
    return boardsService.getSettings().then(function(settings) {
        var mode = tilesModes[settings.mode] || tilesModes.mix;
        return mode.maxCount;
    });
}

function checkIfSiteAlreadyAdded(url) {
    return checkFirstLaunch().then(function(isFirst) {
        if (isFirst) {
            return sharingTempCache.has(urlUtils.normalize(url))
                .then(function(has) {
                    return {
                        isAdded: has,
                        canAdd: true
                    };
                });
        }

        return Promise.all([
            getPopularSites(),
            getMaxTilesCount()
        ])
            .then(function(data) {
                var boards = data[0];
                var maxTilesCount = data[1];

                var existBoardWithSpace = boards.some(function(board) {
                    return board.tiles.length < maxTilesCount;
                });

                var canAdd = existBoardWithSpace || boards.length < tileConstants.MAX_BOARDS_COUNT;

                var isAdded = boards.some(function(board) {
                    return board.tiles.some(function (tile) {
                        try {
                            return urlUtils.compare(tile.url, url);
                        } catch (err) {
                            return false;
                        }
                    });
                });

                return {
                    isAdded: isAdded,
                    canAdd: canAdd
                };
            });
    });
}

function addSite(url, source) {
    var tileSource = source || { url: url };

    return checkFirstLaunch()
        .then(function (isFirst) {
            if (isFirst) {
                return sharingTempCache.put(urlUtils.normalize(url), tileSource);
            }

            return Promise.all([
                getPopularSites(),
                getMaxTilesCount()
            ])
                .then(function(data) {
                    var boards = data[0].slice();
                    var maxTilesCount = data[1];

                    if (boards.length >= tileConstants.MAX_BOARDS_COUNT) {
                        var lastBoardWithSpaceIndex = boards.slice().reverse().findIndex(function(board) {
                            return board.tiles.length < maxTilesCount;
                        });
                        boards[boards.length - lastBoardWithSpaceIndex - 1].tiles.push(tileSource);
                    } else {
                        var lastBoard = boards[boards.length - 1];

                        if (lastBoard && lastBoard.tiles.length < maxTilesCount) {
                            lastBoard.tiles.push(tileSource);
                        } else {
                            var newBoard = {
                                tiles: [ tileSource ]
                            };
                            boards.push(newBoard);
                        }
                    }

                    return boards;
                })
                .then(function(result) {
                    return savePopularSites(result).then(function() { return boardsService.flushBoards(); });
                });
        })
        .then(function() {
            notify({ type: 'tiles_saved', originatorId: MOCK_SENDER_ID });
        });
}

function removeSite(url) {
    return getPopularSites()
        .then(function(data) {
            var boards = data.slice();

            var tileIndex;
            var indexOfBoardWithSite = boards.findIndex(function(board) {
                tileIndex = board.tiles.findIndex(function(tile) {
                    try {
                        return urlUtils.compare(tile.url, url);
                    } catch (err) {
                        return false;
                    }
                });

                return tileIndex !== -1;
            });

            if (indexOfBoardWithSite !== -1) {
                var board = boards[indexOfBoardWithSite];
                board.tiles.splice(tileIndex, 1);

                if (board.tiles.length === 0) {
                    boards.splice(indexOfBoardWithSite, 1);
                }
            }

            return boards;
        })
        .then(savePopularSites)
        .then(function() { return boardsService.flushBoards(); })
        .then(function() {
            notify({ type: 'tiles_saved', originatorId: MOCK_SENDER_ID });
        });
}

function updateHints() {
    return getHints()
        .then(function(data) {
            return hintsService.updateHints(data.hints);
        })
        .then(saveHints);
}

function calculateModeForBoards(boards) {
    const maxTilesCountOnBoard = arrayUtils.getMax(boards.map(board => board.tiles.length));
    let modeName = tilesModes.large.name;

    if (maxTilesCountOnBoard > tilesModes.medium.maxCount) {
        modeName = tilesModes.small.name;
    } else if (maxTilesCountOnBoard > tilesModes.large.maxCount) {
        modeName = tilesModes.medium.name;
    }

    return modeName;
}

function setInitialTileMode(isFirstLaunch) {
    return boardsService.saveSettings({ mode: tilesModes.mix.name });

    // TODO - режимы отложены до лучших времен, поэтому включен дефолтный смешанный режим (соответствующий старому поведению)
    //if (isFirstLaunch) {
    //    return boardsService.saveSettings({ mode: tilesModes.medium.name });
    //}
    //
    //return getBoardsData().then(data => {
    //    const settings = data.settings;
    //    const boards = data.boards;
    //
    //    if (!settings.mode) {
    //        return boardsService.saveSettings({ mode: calculateModeForBoards(boards) });
    //    }
    //});
}

function init() {
    void 0;

    return updateHints()
        .then(checkFirstLaunch)
        .then(function(isFirst) {
            setInitialTileMode(isFirst);

            if (isFirst) {
                return updateTilesJsonIfNeeded();
            }

            return checkCacheVersion().then(getAlgorithm).then(addMetricAlgorithmParam);
        })
        .then(updatePresetsJsonIfNeeded)
        .catch(function(err) {
            void 0;
        });
}

function restart() {
    void 0;
    return updateHints()
        .then(getAlgorithm)
        .then(addMetricAlgorithmParam)
        .then(updatePresetsJsonIfNeeded)
        .then(updateTilesJsonIfNeeded)
        .catch(function(err) {
            void 0;
        });
}

createMessageListener();

// Run initialization once per page load; requests are queued until it finishes.
// The Firefox background page loads the backend only to serve the address-bar button:
// it must not run the start-up routine that the new tab page runs.
backend.ready = window.__ntpBackendPassive ? Promise.resolve() : checkFirstLaunch().then(function(isFirst) {
    return isFirst ? init() : restart();
}).catch(function() { });

},{"../common/factory/chrome-factory":79,"../common/factory/localstorage-factory":80,"../common/models/tile-constants":97,"../common/utils/array":109,"../common/utils/async-foreach":110,"../common/utils/polyfills":116,"../common/utils/site-array-builder":117,"../common/utils/strings":118,"../common/utils/url-utils":119,"./../common/constants/extension-ids":73,"./../common/constants/tiles-modes":78,"./../common/services/specific-values-service":102,"./lib/boards":2,"./lib/cache/favicon-cache":5,"./lib/cache/image-cache":6,"./lib/cache/meta-cache":7,"./lib/cache/sharing-temp-cache":11,"./lib/default-sites":15,"./lib/extensions":17,"./lib/favorites":18,"./lib/hints":19,"./lib/history":20,"./lib/json-services/add-showcase-json-service":23,"./lib/json-services/games-showcase-json-service":24,"./lib/json-services/games-widget-json-service":25,"./lib/json-services/presets-json-service":27,"./lib/json-services/themes-json-service":29,"./lib/json-services/tiles-json-service":30,"./lib/master-plugin-wrapper":33,"./lib/metrics/metrics-service":35,"./lib/notifications":36,"./lib/persistence":38,"./lib/presets":40,"./lib/promo-service":41,"./lib/recommendations":42,"./lib/recommended-sites":43,"./lib/social/social-service":54,"./lib/tile-info-service":56,"./lib/tile-info-services/custom-image":60,"./lib/tile-info-services/meta":64,"./lib/tile-info-services/promo-image":67,"./lib/utils":69,"./lib/vb-imported-sites":70,"./lib/widgets":71,"merge":134}],
"2":[function(require,module,exports){
"use strict";

var boardsCache = require('./cache/boards-cache');
var boardsSettingsCache = require('./cache/boards-settings-cache');
var persistence = require('./persistence');
var MAX_TILES_COUNT = require('../../common/models/tile-constants').MAX_TILES_COUNT;
var guid = require('../../common/utils/guid');

var BOARDS_SETTINGS_KEY = 'boards-settings';
var boardsSettings;

function getBoards() {
    return boardsCache.get('boards');
}

function saveBoards(boards) {
    return boardsCache.put('boards', boards);
}

function getSettings() {
    if (boardsSettings) {
        return Promise.resolve(boardsSettings);
    }

    return persistence.loadExt(BOARDS_SETTINGS_KEY).then(settings => {
        if (settings) {
            return Promise.resolve(settings);
        }

        return boardsSettingsCache.has(BOARDS_SETTINGS_KEY).then(function(hasSettings) {
            return hasSettings ? boardsSettingsCache.get(BOARDS_SETTINGS_KEY) : { };
        });
    });
}

function saveSettings(newSettings) {
    return getSettings().then(oldSettings => {
        void 0;
        return persistence.save(BOARDS_SETTINGS_KEY, Object.assign({}, oldSettings, newSettings));
    });
}

function init(boards) {
    return Promise.all([
        saveBoards(boards),
        saveSettings({ activeBoardIndex: 0 })
    ]);
}

module.exports = {
    initWithTiles(sites, boardsCount) {
        boardsCount = boardsCount || 1;

        var boards = [];
        var sitesCopy = sites.slice(0);

        if (boardsCount === 1) {
            boards = [{
                tiles: sitesCopy
            }];
        } else {
            for (var i = 0; i < boardsCount; ++i) {
                var notFirstBoardWithNoTiles = i > 0 && sites.length === 0;
                if (!notFirstBoardWithNoTiles) {
                    boards.push({
                        tiles: sitesCopy.splice(0, MAX_TILES_COUNT)
                    });
                }
            }
        }

        return init(boards);
    },

    initWithBoards: init,

    getBoards,

    saveBoards,

    // write pending board changes to storage right away (used before telling other pages)
    flushBoards: function() { return boardsCache.flush(); },

    getSettings,

    saveSettings,

    getTiles() {
        return getBoards().then(function(boards) {
            return boards.reduce(function(prev, curr) {
                return prev.concat(curr.tiles);
            }, []);
        });
    },

    eliminateDuplicateIds() {
        return getBoards().then(function(boards) {
            const idHash = new Set();

            boards.forEach(function(board) {
                board.tiles.forEach(function(tile) {
                    const id = tile.id.toString();
                    if (idHash.has(id)) {
                        tile.id = guid();
                    }
                    idHash.add(id);
                });
            });
            return saveBoards(boards);
        }).catch(function() {
            return false;
        });
    }
};
},{"../../common/models/tile-constants":97,"../../common/utils/guid":113,"./cache/boards-cache":3,"./cache/boards-settings-cache":4,"./persistence":38}],
"3":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('boards');

module.exports = cache;
},{"./named-cache":8}],
"4":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('boards-settings');

module.exports = cache;
},{"./named-cache":8}],
"5":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('favicons');

module.exports = cache;
},{"./named-cache":8}],
"6":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('images');

module.exports = cache;
},{"./named-cache":8}],
"7":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('meta');

module.exports = cache;
},{"./named-cache":8}],
"8":[function(require,module,exports){
"use strict";

var persistence = require('./../persistence');

function throttle(callback, limit) {
    var wait = false;
    var timeoutId = -1;
    return function(force) {
        if (force === true) {
            window.clearTimeout(timeoutId);
            wait = false;
        }

        if (wait === true) {
            return Promise.resolve();
        }

        wait = true;
        timeoutId = window.setTimeout(function() {
            wait = false;
        }, limit);

        return callback.call();
    };
}

var OperationType = {
    ADD: 0,
    REMOVE: 1,
    REMOVE_ALL: 2
};

module.exports = function(name, interval) {
    var cache;
    var operationQueue = [];
    var syncInterval = interval || 300;

    function read() {
        if (cache) {
            return Promise.resolve(cache);
        }

        return persistence.load(name).then(function(data) {
            cache = data[name] || { };
            return cache;
        });
    }

    function enqueueOperation(type, item) {
        operationQueue.push({ type, item });
        return sync();
    }

    function persist() {
        return read().then(function(c) {
            let operation;
            for (var i = 0, n = operationQueue.length; i < n; i++) {
                operation = operationQueue[i];

                if (operation.type === OperationType.ADD) {
                    c[operation.item.key] = operation.item.value;
                }

                if (operation.type === OperationType.REMOVE) {
                    c[operation.item.key] = null;
                    delete c[operation.item.key];
                }

                if (operation.type === OperationType.REMOVE_ALL) {
                    c = {};
                }
            }
            return persistence.save(name, c).then(function() {
                cache = undefined; // Reset caching
            });
        });
    }

    var sync = throttle(persist, syncInterval);

    // Several new-tab pages may run at once, each with its own in-memory copy:
    // drop the copy whenever the stored value changes.
    if (window.chrome && chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function(changes, area) {
            if (area === 'local' && changes.hasOwnProperty(name)) {
                cache = undefined;
            }
        });
    }

    return {
        has: function(key) {
            return read().then(function(c) {
                return c.hasOwnProperty(key);
            });
        },
        getKeys: function() {
            return read().then(function(c) {
                return Object.keys(c);
            });
        },
        get: function(key) {
            return read().then(function(c) {
                if (c.hasOwnProperty(key)) {
                    return c[key];
                }

                throw new Error('Key not found' + key);
            });
        },
        getAll: function() {
            return read().then(function(c) {
                var result = [];

                for (var key in c) {
                    if (c.hasOwnProperty(key)) {
                        result.push(c[key]);
                    }
                }

                return result;
            });
        },
        put: function(key, value) {
            return enqueueOperation(OperationType.ADD, { key, value });
        },
        remove: function(key) {
            return enqueueOperation(OperationType.REMOVE, { key });
        },
        removeAll: function() {
            return enqueueOperation(OperationType.REMOVE_ALL);
        },
        flush: function() {
            return sync(true);
        },
        clear: function() {
            cache = undefined;
        }
    };
};
},{"./../persistence":38}],
"9":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('preset-images');

module.exports = cache;
},{"./named-cache":8}],
"10":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('promo-images');

module.exports = cache;
},{"./named-cache":8}],
"11":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('sharing-temp');

module.exports = cache;
},{"./named-cache":8}],
"12":[function(require,module,exports){
"use strict";

var cache = require('./named-cache')('temp-meta');

module.exports = cache;
},{"./named-cache":8}],
"13":[function(require,module,exports){
"use strict";

var chrome = require('../../common/factory/chrome-factory')();

function wrapChromeCallback(context, operation /*, ...rest */) {
    var extArgs = arguments;

    return new Promise(function(resolve, reject) {
        var callback = function(result) {
            if (chrome.runtime.lastError) {
                return reject(new Error(chrome.runtime.lastError));
            }

            return resolve(result);
        };

        var args = [].splice.call(extArgs, 2).concat(callback);

        context[operation].apply(context, args);
    });
}

module.exports = {
    wrapChromeCallback: wrapChromeCallback
};
},{"../../common/factory/chrome-factory":79}],
"14":[function(require,module,exports){
"use strict";

var utils = require('./utils');

var PALETTE = [
    createColorObject(0x00, 0x52, 0xdd),
    createColorObject(0xf1, 0x5f, 0x1f),
    createColorObject(0xf8, 0x98, 0x24),
    createColorObject(0x36, 0xbb, 0xb6),
    createColorObject(0x00, 0x7e, 0xff),
    createColorObject(0x6d, 0xab, 0x1a),
    createColorObject(0xb7, 0xc0, 0x0e),
    createColorObject(0xdd, 0xb1, 0x0e),

    createColorObject(0x34, 0x1e, 0x64),
    createColorObject(0x6d, 0xab, 0x1a),
    createColorObject(0x00, 0xac, 0xed),
    createColorObject(0xdd, 0xb1, 0x0e),
    createColorObject(0x00, 0x98, 0xb3),
    createColorObject(0x94, 0xbe, 0x4b),
    createColorObject(0x3b, 0x2c, 0x97),
    createColorObject(0xd6, 0x37, 0x00),

    createColorObject(0x00, 0x98, 0xb3),
    createColorObject(0x62, 0x30, 0x8a),
    createColorObject(0x12, 0x32, 0x9a),
    createColorObject(0x00, 0x7e, 0xff),
    createColorObject(0xb7, 0xc0, 0x0e),
    createColorObject(0x64, 0x56, 0xbb),
    createColorObject(0xff, 0x78, 0x00),
    createColorObject(0x00, 0xac, 0xed)
];

function getContrastIndex(colorObj) {
    return (parseInt(colorObj.r) * 299 + parseInt(colorObj.g) * 587 + parseInt(colorObj.b) * 144) / 1000;
}

function getBrightnessDifference(c1, c2) {
    return getContrastIndex(c1) - getContrastIndex(c2);
}

function getHueDifference(c1, c2) {
    return Math.abs(c1.r - c2.r) + Math.abs(c1.g - c2.g) + Math.abs(c1.b - c2.b);
}

function isDark(colorObj) {
    var white = whiteColor();

    var brightnessDifference = getBrightnessDifference(white, colorObj);
    var hueDifference = getHueDifference(white, colorObj);

    return brightnessDifference <= 125 || hueDifference <= 300;
}

function isTransparent(colorObj) {
    return colorObj.hasOwnProperty('a') && colorObj.a < 0.2;
}

function makeRgb(colorObj) {
    return [ 'rgb(', colorObj.r, ',', colorObj.g, ',', colorObj.b, ')' ].join('');
}

function makeRgba(colorObj) {
    return [ 'rgba(', colorObj.r, ',', colorObj.g, ',', colorObj.b, ',', colorObj.a, ')' ].join('');
}

function createColorObject(r, g, b, a) {
    return { r: r, g: g, b: b, a: a === undefined ? 1.0 : a };
}

function whiteColor() {
    return createColorObject(255, 255, 255, 1);
}

function randomColor(palette) {
    return palette[utils.randomInt(0, palette.length - 1)];
}

function randomColorFromDefaultPalette() {
    return randomColor(PALETTE);
}

function getTheme(colorObj, ignoreAlpha) {
    if (ignoreAlpha !== true && (colorObj.a !== undefined && colorObj.a < 0.1)) {
        return 'dark';
    }

    return isDark(colorObj) ? 'dark' : 'light';
}

function needsBorder(colorObj) {
    return (colorObj.a < 0.05 || (colorObj.r === 255 && colorObj.g === 255 && colorObj.b === 255));
}

function defaultIconBackgroundObject() {
    return { r: 0, g: 0, b: 0, a: 0.6 };
}

function defaultIconBackground() {
    return makeRgba(defaultIconBackgroundObject());
}

module.exports = {
    isDark: isDark,
    makeRgb: makeRgb,
    makeRgba: makeRgba,
    getTheme: getTheme,
    whiteColor: whiteColor,
    randomColor: randomColor,
    needsBorder: needsBorder,
    isTransparent: isTransparent,
    createColorObject: createColorObject,
    defaultIconBackground: defaultIconBackground,
    defaultIconBackgroundObject: defaultIconBackgroundObject,
    randomColorFromDefaultPalette: randomColorFromDefaultPalette
};
},{"./utils":69}],
"15":[function(require,module,exports){
"use strict";

var generator = require('./demo-site-generator');
var url = '';

var sampleData = generator([
    { title: 'Google', url: 'https://www.google.com' },
    { title: 'YouTube', url: 'https://youtube.com' },
    { title: 'Википедия', url: 'https://www.wikipedia.org/' },
    { title: 'ВКонтакте', url: 'https://vk.com' },
    { title: 'Яндекс', url: 'https://ya.ru' },
    { title: 'Gmail', url: 'https://mail.google.com' },
    { title: 'Одноклассники', url: 'https://ok.ru' },
    { title: 'Telegram Web', url: 'https://web.telegram.org' },
    { title: 'Google Переводчик', url: 'https://translate.google.com' },
    { title: 'Google Карты', url: 'https://maps.google.com' },
    { title: 'GitHub', url: 'https://github.com' },
    { title: 'Хабр', url: 'https://habr.com' }
]);

module.exports = {
    load: function() {
        return new Promise(function(resolve) {
            setTimeout(function() {
                resolve(sampleData);
            });
        });
    }
};
},{"./demo-site-generator":16,"./xhr-proxy":72}],
"16":[function(require,module,exports){
"use strict";

var guid = require('../../common/utils/guid');

function createTile(params) {
    return Object.assign({}, params, {
        id: params.id || guid(),
        url: params.url || 'http://mail.ru',
        title: params.title || 'm@il.ru',
        visitCount: isNaN(params.visitCount) ? 0 : params.visitCount
    });
}

module.exports = function(data) {
    var result = [ ];

    data.forEach(function(item) {
        result.push(createTile(item || { }));
    });

    return result;
};


},{"../../common/utils/guid":113}],
"17":[function(require,module,exports){
"use strict";

const chrome = require('../../common/factory/chrome-factory')();
const chromeUtils = require('./chrome-utils');

const extensionIds = require('./../../common/constants/extension-ids');
const tileFactory = require('../../common/factory/tile-factory');
const TileType = require('../../common/models/tile-type');
const MediaTileType = require('../../common/constants/media-tiles-types');
const widgets = require('./widgets');

module.exports = {
    list() {
        return Promise.resolve([ ]);
    },

    hasExtension(id) {
        return this.list().then(extensions => {
            void 0;
            return extensions.findIndex(info => {
                return info.id === id && info.enabled === true;
            }) !== -1;
        });
    },

    getAllExtensionsList() {
        // погода и курсы — открытые источники, почта — mail/background.js
        return Promise.resolve([
            widgets.getSource(TileType.EMAIL),
            widgets.getSource(TileType.WEATHER),
            widgets.getSource(TileType.CURRENCY)
        ]);
    },

    getPredefinedExtensionsList() {
        const predefinedTypesList = [
            TileType.EMAIL,
            TileType.SITE,
            TileType.HORO,
            TileType.WEATHER,
            TileType.MUSIC,
            TileType.CURRENCY,
            TileType.SHOWCASE,
            MediaTileType.RECIPES,
            MediaTileType.HITECH
        ];

        return this.getAllExtensionsList().then(list =>{
            return list.filter(item => predefinedTypesList.includes(item.type));
        });
    }
};
},{"../../common/constants/media-tiles-types":74,"../../common/factory/chrome-factory":79,"../../common/factory/tile-factory":81,"../../common/models/tile-type":98,"./../../common/constants/extension-ids":73,"./chrome-utils":13,"./widgets":71}],
"18":[function(require,module,exports){
"use strict";

var utils = require('./chrome-utils');
var chrome = require('../../common/factory/chrome-factory')();
var urlUtils = require('../../common/utils/url-utils');

function sitesFromBookmarks(bkArr) {
    var sitesArray = [];
    bkArr.forEach(function(bk) {
        if (bk.children && bk.children.length > 0 ) {
            sitesArray = sitesArray.concat(sitesFromBookmarks(bk.children));
        } else if (!bk.children && bk.url && urlUtils.isValidUrl(bk.url)){
            sitesArray.push(bk);
        }
    });
    return sitesArray;
}

function getBookmarksTree() {
    return utils.wrapChromeCallback(chrome.bookmarks, 'getTree');
}

function getFavorites() {
    if (favorites.length === 0) {
        return getBookmarksTree().then(function(tree) {
            favorites = sitesFromBookmarks(tree);
            return favorites;
        });
    }

    return new Promise(function(resolve){
        resolve(favorites);
    });
}

chrome.bookmarks.onCreated.addListener(function() {
    void 0;
    getBookmarksTree().then(function(tree) {
        favorites = sitesFromBookmarks(tree);
    });
});

var favorites = [];

module.exports = {
    getFavorites: getFavorites
};
},{"../../common/factory/chrome-factory":79,"../../common/utils/url-utils":119,"./chrome-utils":13}],
"19":[function(require,module,exports){
"use strict";

var GuideType = require('../../common/models/guide-type');
var RuleType = require('../../common/models/guide-rule-type');

var hints = [
    {
        type: GuideType.HINT,
        events: {
            show: 'addTile',
            disable: 'newTile'
        },
        disabled: false,
        selector: '.add-button',
        positioningMode: 'center',
        shift: {
            left: {
                value: -110,
                unit: '%'
            },
            top: {
                value: 0,
                unit: 'px'
            }
        },
        className: 'hint-add-tile',
        description: 'добавляйте любимые сайты!',
        imgUrl: '/img/hints/add-tile.png',
        displayRule: {
            type: RuleType.TIME,
            data: {
                timeUntilDisplay: 24 * 60 * 60 * 1000 //1 day
            }
        }
    },
    {
        type: GuideType.HINT,
        events: {
            show: 'popUp'
        },
        disabled: false,
        selector: '.add-site-form',
        positioningMode: 'right-top',
        shift: {
            left: {
                value: 25,
                unit: '%'
            },
            top: {
                value: -25,
                unit: '%'
            }
        },
        className: 'hint-popup',
        description: 'Введите<br>название сайта<br>или выберите<br>сайт из списка',
        imgUrl: null,
        displayRule: {
            type: RuleType.COUNT,
            data: {
                maxDisplayCount: 1
            }
        }
    },
    {
        type: GuideType.HINT,
        events: {
            show: 'dragTile'
        },
        disabled: false,
        selector: '.drag-zone.right .drag-slider',
        positioningMode: 'center',
        shift: {
            left: {
                value: -75,
                unit: '%'
            },
            top: {
                value: -100,
                unit: '%'
            }
        },
        className: 'hint-dragtile',
        description: 'Перетащите сайт<br>сюда, чтобы<br>переместить его<br>на следующий<br>экран',
        imgUrl: null,
        displayRule: {
            type: RuleType.COUNT,
            data: {
                maxDisplayCount: 1
            }
        }
    },
    {
        type: GuideType.HINT,
        events: {
            show: 'restoreTile'
        },
        disabled: false,
        selector: '.restore-block',
        positioningMode: 'right',
        shift: {
            left: {
                value: 60,
                unit: '%'
            },
            top: {
                value: 30,
                unit: '%'
            }
        },
        className: 'hint-restore-tile',
        description: 'можно восстановить удаленные сайты',
        imgUrl: '/img/hints/restore-tile.png',
        displayRule: {
            type: RuleType.COUNT,
            data: {
                maxDisplayCount: 1
            }
        }
    },
    {
        type: GuideType.HINT,
        events: {
            show: 'canDragTile',
            disable: 'draggingTile'
        },
        disabled: false,
        selector: '.grid',
        positioningMode: 'center',
        shift: {
            left: {
                value: 55,
                unit: '%'
            },
            top: {
                value: 0,
                unit: 'px'
            }
        },
        className: 'hint-can-drag-tile',
        description: 'переставляйте сайты в нужном порядке',
        imgUrl: '/img/hints/can-drag-tile.png',
        displayRule: {
            type: RuleType.TIME,
            data: {
                timeUntilDisplay: 2 * 24 * 60 * 60 * 1000 //2 days
            }
        }
    },
    {
        type: GuideType.HINT,
        events: {
            show: 'moreThemes',
            disable: 'openThemesPanel'
        },
        disabled: false,
        selector: '.theme-shortcut .shortcut-title',
        positioningMode: 'top',
        shift: {
            left: {
                value: -60,
                unit: '%'
            },
            top: {
                value: -100,
                unit: '%'
            }
        },
        className: 'hint-more-themes',
        description: 'больше красивых фонов',
        imgUrl: '/img/hints/hint-more-themes.png',
        displayRule: {
            type: RuleType.TIME,
            data: {
                timeUntilDisplay: 3 * 24 * 60 * 60 * 1000 //3 days
            }
        }
    }
];

module.exports = {
    loadHints: function() {
        return new Promise(function(resolve) {
            resolve(hints);
        });
    },
    updateHints: function(oldHints) {
        if (!oldHints) {
            return hints;
        }

        var hintsToAdd = [];
        hints.forEach(function(newHint) {
            var index = oldHints.findIndex(function(oldHint) {
                return newHint.events.show === oldHint.events.show;
            });

            if (index === -1) {
                hintsToAdd.push(newHint);
            } else {
                oldHints[index] = Object.assign({}, oldHints[index], newHint);
            }
        });

        return oldHints.concat(hintsToAdd);
    }
};
},{"../../common/models/guide-rule-type":87,"../../common/models/guide-type":88}],
"20":[function(require,module,exports){
"use strict";

var utils = require('./chrome-utils');
var chrome = require('../../common/factory/chrome-factory')();

function search(options) {
    return utils.wrapChromeCallback(chrome.history, 'search', options);
}

function getHistoryForLastMonth() {
    var startTime = new Date();
    startTime.setMonth(startTime.getMonth() - 1);

    var endTime = new Date();

    return search({ startTime: startTime.getTime(), endTime: endTime.getTime(), text: '', maxResults: 500 });
}

function getTopSites() {
    return utils.wrapChromeCallback(chrome.topSites, 'get');
}

var historyService = {
    search: search,
    getHistoryForLastMonth: getHistoryForLastMonth,
    getTopSites: getTopSites
};

module.exports = historyService;
},{"../../common/factory/chrome-factory":79,"./chrome-utils":13}],
"21":[function(require,module,exports){
"use strict";

var urlChecker = require('./url-checker');

module.exports = {
    check: function(url) {
        return new Promise(function(resolve) {
            // Not all servers respond to HEAD request
            urlChecker.check(url).then(function(res) {
                if (res.headers.hasOwnProperty('content-type') && res.headers['content-type'].indexOf('image/') !== -1) {
                    return resolve(true);
                }

                return resolve(false);
            }).catch(function() {
                return resolve(false);
            });
        });
    }
};
},{"./url-checker":68}],
"22":[function(require,module,exports){
"use strict";

//var xhr = require('xhr');
var proxy = require('./xhr-proxy');
var imageUtils = require('./../../common/utils/image-utils');

module.exports = {
    loadAndConvertToDataUrl: function(url) {
        var self = this;

        return self.load(url).then(function(blob) {
            var objectUrl = window.URL.createObjectURL(blob);

            return imageUtils.convertToDataUrl(objectUrl).then(function(dataUrl) {
                self.unload(blob);
                return dataUrl;
            });
        });
    },
    load: function(url) {
        return proxy.load({ url: url, method: 'GET', responseType: 'blob' });
    },
    unload: function(blob) {
        return blob && window.URL.revokeObjectURL(blob);
    }
};
},{"./../../common/utils/image-utils":114,"./xhr-proxy":72}],
"23":[function(require,module,exports){
"use strict";

var factory = require('./showcase-json-service-factory');
var urlKey = 'add-showcases';
var type = 'add';

module.exports = factory.create(urlKey, type);
},{"./showcase-json-service-factory":28}],
"24":[function(require,module,exports){
"use strict";

var factory = require('./showcase-json-service-factory');
var urlKey = 'games-showcases';
var type = 'games';

module.exports = factory.create(urlKey, type);
},{"./showcase-json-service-factory":28}],
"25":[function(require,module,exports){
"use strict";

const UpdateableJsonService = require('./updateable-json-service');
const persistence = require('../persistence');

const JSON_URL_KEY = 'games-widget';
const SETTINGS_KEY = 'games-widget-update-settings';
const WIDGET_CACHE_KEY = 'games-widget';

class GamesWidgetService extends UpdateableJsonService {
    constructor() {
        super(JSON_URL_KEY, SETTINGS_KEY);
    }

    __update(json) {
        return persistence.save(WIDGET_CACHE_KEY, json.widget);
    }

    getWidget() {
        return persistence.loadExt(WIDGET_CACHE_KEY);
    }
}

module.exports = new GamesWidgetService();
},{"../persistence":38,"./updateable-json-service":32}],
"26":[function(require,module,exports){
"use strict";

// All catalogs (sites, themes, showcases) are bundled with the extension in /data.
// Nothing is downloaded from remote servers.
var fetchService = require('../../../common/services/fetch-service');

var FILES = {
    'tiles': 'tiles.json',
    'presets': 'presets.json',
    'add-showcases': 'add-showcases.json',
    'games-showcases': 'games-showcases.json',
    'games-widget': 'games-widget.json',
    'themes': 'themes.json'
};

function load(url) {
    return fetchService.get(url);
}

function loadByKey(key) {
    if (!FILES.hasOwnProperty(key)) {
        return Promise.reject(new Error('Unknown json key ' + key));
    }

    return load(chrome.runtime.getURL('data/' + FILES[key]));
}

module.exports = {
    load: load,
    loadByKey: loadByKey
};
}
,{"../../../common/services/fetch-service":100,"../persistence":38}],
"27":[function(require,module,exports){
"use strict";

const merge = require('merge');

const UpdateableJsonService = require('./updateable-json-service');
const persistence = require('../persistence');
const widgets = require('../widgets');
const presetImageService = require('../tile-info-services/preset-image');
const extend = require('../../../common/utils/extend');
const urlUtils = require('../../../common/utils/url-utils');
const arrayUtils = require('../../../common/utils/array');
const asyncForEach = require('../../../common/utils/async-foreach');

const JSON_URL_KEY = 'presets';
const SETTINGS_KEY = 'presets-update-settings';
const PRESETS_CACHE_KEY = 'presets';
const PRESETS_USER_SETTINGS_KEY = 'presets-user-settings';
const PRESETS_HAVE_UPDATES_KEY = 'presets-have-updates';
const WIDGET_REGEXP = /^widget:/i;

function mapper(record) {
    if (typeof record === 'object') {
        return record;
    }

    if (WIDGET_REGEXP.test(record)) {
        return widgets.getSource(record.replace(WIDGET_REGEXP, ''));
    }

    return { url: record };
}

function savePresets(value) {
    return persistence.save(PRESETS_CACHE_KEY, value);
}

function getPresetsData() {
    return persistence.loadExt(PRESETS_CACHE_KEY).then(data => data ? data : { });
}

function setIfHaveUpdates(haveUpdates) {
    return persistence.save(PRESETS_HAVE_UPDATES_KEY, haveUpdates);
}

function getPresetByRfr(rfr) {
    return getPresetsData().then(data => {
        const key = findKey(data.rfr, rfr);

        if (key) {
            return data.presets[data.rfr[key]];
        }

        return null;
    });
}

function getUserSettings() {
    return persistence.loadExt(PRESETS_USER_SETTINGS_KEY);
}

function saveUserSettings(value) {
    return persistence.save(PRESETS_USER_SETTINGS_KEY, value);
}

function checkAndSaveDefaultUserSettings(value) {
    return getUserSettings().then(settings => {
        if (settings === null) {
            return saveUserSettings(value);
        }

        return true;
    });
}

function findKey(source, rfr) {
    return Object.keys(source).find(i => i === rfr);
}

function swapKeyAndValue(obj){
    const result = {};

    Object.keys(obj).forEach(key => {
        result[obj[key]] = key;
    });

    return result;
}

class PresetsJsonService extends UpdateableJsonService {
    constructor() {
        super(JSON_URL_KEY, SETTINGS_KEY);
    }

    __update(json) {
        function getCategoriesKeys(categories) {
            return arrayUtils.uniq(categories.reduce((prev, curr) => {
                return prev.concat(curr.presets);
            }, []));
        }

        const newPresetsData = json.presets || { };
        const newCategoriesKeys = getCategoriesKeys(newPresetsData.categories || []);

        return getPresetsData().then(oldPresetsData => {
            const oldCategoriesKeys = getCategoriesKeys(oldPresetsData.categories || []);
            const hasUpdates = newCategoriesKeys.some(newKey => !oldCategoriesKeys.includes(newKey));

            if (hasUpdates) {
                setIfHaveUpdates(true);
            }

            return Promise.all([
                checkAndSaveDefaultUserSettings({}),
                savePresets(newPresetsData)
            ]);
        });
    }

    matchesPreset(rfr) {
        return getPresetsData().then(data => {
            return data ? (findKey(data.rfr, rfr) !== undefined) : false;
        });
    }

    getPresetTilesData(rfr) {
        return getPresetByRfr(rfr).then(preset => {
            if (preset === null) {
                return [];
            }

            return {
                tiles: preset.tiles.map(mapper),
                boardsCount: preset.boardsCount !== undefined ? preset.boardsCount : 1,
                tilesCount: preset.tilesCount !== undefined ? preset.tilesCount : [24]
            };
        });
    }

    preparePresetTiles(tiles) {
        const queue = tiles
            .filter(tile => (typeof tile === 'object' && tile.hasOwnProperty('imageUrl')))
            .map(tile => {
                const url = tile.url;
                const key = urlUtils.isDomain(url) ? urlUtils.getHostname(url) : url;
                return presetImageService.save(key, {
                    title: tile.title,
                    image: tile.imageUrl,
                    url: tile.url
                });
            });

        if (queue.length === 0) {
            return Promise.resolve(tiles);
        }

        return Promise.all(queue).then(() => tiles);
    }

    getPresetTheme(rfr) {
        return getPresetByRfr(rfr).then(preset => {
            if (preset === null || !preset.hasOwnProperty('theme')) {
                return null;
            }

            return preset.theme;
        });
    }

    getPresetsInfo() {
        return getPresetsData()
            .then(data => {
                return Object.entries(data.rfr)
                    .map(entry => {
                        const rfr = entry[0];
                        const presetKey = entry[1];
                        const preset = data.presets[presetKey];

                        return {
                            id: rfr,
                            title: preset.title,
                            description: preset.description,
                            theme: preset.theme,
                            preview: preset.preview,
                            boardsCount: preset.boardsCount,
                            isNew: preset.isNew
                        };
                    });

            })
            .catch(() => {
                return [];
            });
    }

    getPresetInfo(rfr) {
        return this.getPresetsInfo().then(presets => {
            const presetInfo = presets.find(preset => preset.id === rfr);
            return presetInfo || null;
        });
    }

    getCategories() {
        return getPresetsData()
            .then(data => {
                const keyToRfrMap = swapKeyAndValue(data.rfr);
                const categories = data.categories;

                // replace presets keys with rfrs because we use rfrs as preset id in app
                if (Array.isArray(categories)) {
                    categories.forEach(category => {
                        let presets = category.presets;
                        presets = Array.isArray(presets) ? presets : [];
                        category.presets = presets.map(presetKey => keyToRfrMap[presetKey]);
                    });
                }

                return categories || [];
            })
            .catch(() => {
                return [];
            });
    }

    isPresetWithTargeting(rfr) {
        return getPresetByRfr(rfr).then(preset => {
            if (preset === null || !preset.hasOwnProperty('targeting')) {
                return false;
            }

            return preset.targeting;
        });
    }

    haveUpdates() {
        return persistence.loadExt(PRESETS_HAVE_UPDATES_KEY)
            .then(value => (value === null ? true : value))
            .catch(() => true);
    }

    resetUpdates() {
        return setIfHaveUpdates(false);
    }
}

module.exports = new PresetsJsonService();
},{"../../../common/utils/array":109,"../../../common/utils/async-foreach":110,"../../../common/utils/extend":112,"../../../common/utils/url-utils":119,"../persistence":38,"../tile-info-services/preset-image":66,"../widgets":71,"./updateable-json-service":32,"merge":134}],
"28":[function(require,module,exports){
"use strict";

const merge = require('merge');

const UpdateableJsonService = require('./updateable-json-service');
const persistence = require('../persistence');
const extend = require('../../../common/utils/extend');
const urlUtils = require('../../../common/utils/url-utils');

const SETTINGS_KEY = 'showcase-update-settings';
const SHOWCASE_CACHE_KEY = 'showcase';

function formatPrefix(prefix, key) {
    return `${prefix}-${key}`;
}

class ShowcaseJsonService extends UpdateableJsonService {
    constructor(url, keyPrefix) {
        super(url, formatPrefix(keyPrefix, SETTINGS_KEY));
        this.__keyPrefix = keyPrefix;
    }

    __update(json) {
        return persistence.save(formatPrefix(this.__keyPrefix, SHOWCASE_CACHE_KEY), json.showcase);
    }

    getShowcase() {
        void 0;
        return persistence.loadExt(formatPrefix(this.__keyPrefix, SHOWCASE_CACHE_KEY));
    }
}

module.exports = {
    create: function(url, type) {
        return new ShowcaseJsonService(url, type);
    }
};
},{"../../../common/utils/extend":112,"../../../common/utils/url-utils":119,"../persistence":38,"./updateable-json-service":32,"merge":134}],
"29":[function(require,module,exports){
"use strict";

const extend = require('../../../common/utils/extend');
const UpdateableJsonService = require('./updateable-json-service');
const ThemesData = require('../../../common/models/themes-data');
const persistence = require('../persistence');
const merge = require('merge');
const guid = require('../../../common/utils/guid');
const objectUtils = require('../../../common/utils/object-utils');

const JSON_URL_KEY = 'themes';
const SETTINGS_KEY = 'themes-update-settings';
const THEMES_KEY = 'themes';
const USER_SETTINGS_KEY = 'themes-user-settings';

function load(key) {
    return persistence.load(key).then(data => {
        return data.hasOwnProperty(key) ? data[key] : {};
    });
}

function save(key, value) {
    return persistence.save(key, value);
}

function getSettings() {
    return load(USER_SETTINGS_KEY);
}

function updateSettings(newSettings) {
    return getSettings().then(oldSettings => {
        return merge.recursive(true, oldSettings, newSettings);
    });
}

function clearLocalImages() {
    return getSettings().then(oldSettings => {
        oldSettings.localImages = {};
        return oldSettings;
    });
}

function saveSettings(settings) {
    return save(USER_SETTINGS_KEY, settings);
}

class ThemesJsonService extends UpdateableJsonService {
    constructor() {
        super(JSON_URL_KEY, SETTINGS_KEY);
    }

    __update(json) {
        void 0;
        return this.getThemesData().then(themesData => {
            const oldSettings = themesData.settings;
            const oldThemes = themesData.themes;
            const newThemes = json.themes || [];

            return Promise.all([
                save(THEMES_KEY, {
                    themes: newThemes,
                    authors: json.authors || [],
                    categories: json.categories || [],
                    onboardingThemes: json.onboardingThemes || []
                }),
                clearLocalImages().then(saveSettings)
            ]).then(() => {
                const activeThemeId = oldSettings.activeId;
                let activeTheme = newThemes.find(theme => theme.id === activeThemeId);

                // if activeTheme is not presented in new themes json, save it as custom
                if (!activeTheme) {
                    activeTheme = oldThemes.find(theme => theme.id === activeThemeId);
                    const isUserTheme = Array.isArray(oldSettings.userThemes) &&
                        oldSettings.userThemes.find(theme => theme.id === activeThemeId);

                    if (activeTheme && !isUserTheme) {
                        return this.setCustomTheme(null, {
                            fullImage: activeTheme.fullImage,
                            colorScheme: activeTheme.colorScheme,
                            previewImage: activeTheme.previewImage,
                            hidden: false
                        });
                    }
                }
            });
        });
    }

    getThemesData() {
        return Promise.all([
            load(THEMES_KEY),
            getSettings()
        ]).then(data => {
            const themesData = new ThemesData({
                themes: data[0].themes || [ ],
                authors: data[0].authors || [ ],
                categories: data[0].categories || [ ],
                onboardingThemes: data[0].onboardingThemes || [],
                settings: data[1] || { }
            });

            /**
             * Когда рандомные темы, по запросу отдаем данные, лежащие в сторадже, затем
             * вычисляем, какая тема будет следующей и кладем эти данные в сторадж.
             * Такое поведение требуется для получения текущей темы скриптом предзагрузки (preload.js)
              */
            const currThemesData = themesData.addUserThemes().setDefaultThemeIfNeeded();
            const result = merge.recursive(true, {}, currThemesData.data); //TODO - Object.assign??

            const nextThemesData = currThemesData.setRandomThemeIfNeeded();

            this.saveThemesData(nextThemesData.data);

            return result;
        });
    }

    addLocalImageToSettings(themeName, imageUrl) {
        return getSettings().then(settings => {
            settings.localImages = settings.localImages || {};
            settings.localImages[themeName] = imageUrl;

            return saveSettings(settings);
        });
    }

    //TODO - refactor this method and all it's usages
    setCustomTheme(url, options, notActive) {
        options = objectUtils.isObject(options) ? options : {};

        const themeId = guid();
        const theme = {
            id: options.id || themeId,
            name: options.name || 'custom' + themeId,
            fullImage: url || options.fullImage,
            colorScheme: options.colorScheme || 'light',
            hidden: options.hidden !== false,
            previewImage: options.previewImage || url,
            own: !!options.own
        };

        let settingsPromise;

        if (notActive) {
            settingsPromise = getSettings();
        } else {
            settingsPromise = updateSettings({
                activeId: theme.id,
                random: false
            });
        }

        return settingsPromise.then(settings => {
            if (Array.isArray(settings.userThemes)) {
                const themeIndex = settings.userThemes.findIndex(userTheme => {
                    return userTheme.id === theme.id;
                });

                if (themeIndex !== -1) {
                    settings.userThemes[themeIndex] = theme;
                } else {
                    settings.userThemes.unshift(theme);
                }
            } else {
                settings.userThemes = [theme];
            }

            return settings;
        }).then(saveSettings);
    }

    removeCustomTheme(themeName) {
        return getSettings().then(settings => {
            if (Array.isArray(settings.userThemes)) {
                const themeIndex = settings.userThemes.findIndex(userTheme => {
                    return userTheme.name === themeName;
                });

                if (themeIndex !== -1) {
                    settings.userThemes.splice(themeIndex, 1);
                    delete settings.localImages[themeName];
                }
            }

            return settings;
        }).then(saveSettings);
    }

    saveThemesData(data) {
        const settings = data.settings;
        return updateSettings(settings).then(saveSettings);
    }

    makeThemeActive(id) {
        return updateSettings({ activeId: id }).then(saveSettings);
    }

    updateThemesSettings(settings) {
        return updateSettings(settings).then(saveSettings);
    }

}

module.exports = new ThemesJsonService();
},{"../../../common/models/themes-data":96,"../../../common/utils/extend":112,"../../../common/utils/guid":113,"../../../common/utils/object-utils":115,"../persistence":38,"./updateable-json-service":32,"merge":134}],
"30":[function(require,module,exports){
"use strict";

var extend = require('../../../common/utils/extend');
var UpdateableJsonService = require('./updateable-json-service');
var persistence = require('../persistence');
var urlUtils = require('../../../common/utils/url-utils');

var JSON_URL_KEY = 'tiles';
var SETTINGS_KEY = 'custom-images-update-settings';
var CUSTOM_IMAGES_CACHE_KEY = 'custom-images';
var USER_IMAGES_CACHE_KEY = 'images';
var FAVICONS_CACHE_KEY = 'favicons';
var ALIAS_CACHE_KEY = 'aliases';
var META_CACHE_KEY = 'meta';

function TilesJsonService() {
    UpdateableJsonService.call(this, JSON_URL_KEY, SETTINGS_KEY);
}

extend(UpdateableJsonService, TilesJsonService);

var Proto = TilesJsonService.prototype;

function load(key) {
    return persistence.load(key).then(function(data) {
        return data.hasOwnProperty(key) ? data[key] : {};
    });
}

function save(key, value) {
    return persistence.save(key, value);
}

function loadCustomImages() {
    return load(CUSTOM_IMAGES_CACHE_KEY);
}

function loadUserImages() {
    return load(USER_IMAGES_CACHE_KEY);
}

function loadUserFavicons() {
    return load(FAVICONS_CACHE_KEY);
}

function loadUserMeta() {
    return load(META_CACHE_KEY);
}

function loadAliases() {
    return load(ALIAS_CACHE_KEY);
}

function saveCustomImages(value) {
    return save(CUSTOM_IMAGES_CACHE_KEY, value);
}

function saveUserImages(value) {
    return save(USER_IMAGES_CACHE_KEY, value);
}

function saveUserFavicons(value) {
    return save(FAVICONS_CACHE_KEY, value);
}

function saveUserMeta(value) {
    return save(META_CACHE_KEY, value);
}

function saveAliases(value) {
    return save(ALIAS_CACHE_KEY, value);
}

function mapKey(key) {
    return loadAliases().then(function(result) {
        if (result.hasOwnProperty(key)) {
            return result[key];
        }

        return key;
    });
}

Proto.__update = function(json) {
    return loadCustomImages().then(function(currentImages) {
        var newImages = { };
        var aliasRefs = { };

        return Promise.all([ loadUserImages(), loadUserFavicons(), loadUserMeta() ])
            .then(function(results) {
                void 0;

                var userImages = results[0];
                var userFavicons = results[1];
                var userMeta = results[2];

                void 0;

                json.tiles.forEach(function(tile) {
                    var isDomain = urlUtils.isDomain(tile.url);
                    var hostname = urlUtils.getHostname(tile.url);

                    var key = isDomain ? hostname : tile.url; // AMIGO-3864 Extract hostname for root URL's. Keep other URL's unchanged

                    var hasPreviousCustomImage = currentImages.hasOwnProperty(key);

                    var imageWasLoaded = userImages.hasOwnProperty(tile.url);
                    var faviconWasLoaded = userFavicons.hasOwnProperty(hostname);
                    var metaWasAdded = userMeta.hasOwnProperty(tile.url);

                    newImages[key] = tile;

                    if (tile.hasOwnProperty('aliases') && tile.aliases.length !== 0) { // Check for alternate urls
                        tile.aliases.forEach(function(alias) {
                            aliasRefs[alias] = key;
                        });
                    }

                    if (hasPreviousCustomImage) { // Image was in previous json
                        void 0;

                        if (!imageWasLoaded) {
                            return void 0;
                        }

                        if (currentImages[key].image !== tile.image) {
                            void 0;
                            userImages[tile.url] = null;
                            delete userImages[tile.url];
                        }
                    } else { // New image
                        void 0;
                        if (faviconWasLoaded) {
                            void 0;
                            userFavicons[hostname] = null;
                            delete userFavicons[hostname];
                        }
                    }

                    if (metaWasAdded) {
                        void 0;
                        userMeta[tile.url] = null;
                        delete userMeta[tile.url];
                    }
                });

                void 0;

                void 0;

                void 0;
                Object.keys(currentImages).forEach(function(key) {
                    if (!newImages.hasOwnProperty(key)) { // Record was deleted!!!
                        void 0;
                        var entry = currentImages[key];

                        userImages[entry.url] = null;
                        delete userImages[entry.url];

                        userMeta[entry.url] = null;
                        delete userMeta[entry.url];
                    }
                });
                void 0;

                return Promise.all([
                    saveUserImages(userImages),
                    saveUserFavicons(userFavicons),
                    saveUserMeta(userMeta),
                    saveAliases(aliasRefs)
                ]);
            })
            .then(function() {
                return saveCustomImages(newImages);
            });
    });
};

Proto.getAll = function() {
    return loadCustomImages().then(function(result) {
        var keys = Object.keys(result);
        var list = [ ];

        keys.forEach(function(key) {
            if (result.hasOwnProperty(key)) {
                list.push(result[key]);
            }
        });

        return list;
    });
};

Proto.hasImage = function(key) {
    return mapKey(key).then(function(correctKey) {
        return loadCustomImages().then(function(result) {
            return result.hasOwnProperty(correctKey) && !!(result[correctKey].image || result[correctKey].extendedInfo);
        });
    });
};

Proto.getImage = function(key) {
    return mapKey(key).then(function(correctKey) {
        return loadCustomImages().then(function(result) {
            if (result.hasOwnProperty(correctKey) && (result[correctKey].image || result[correctKey].extendedInfo)) {
                return result[correctKey];
            }

            throw new Error('Custom image for `%s` not found', correctKey);
        });
    });
};

module.exports = new TilesJsonService();
},{"../../../common/utils/extend":112,"../../../common/utils/url-utils":119,"../persistence":38,"./updateable-json-service":32}],
"31":[function(require,module,exports){
"use strict";

var namedCacheFactory = require('../cache/named-cache');

var LAST_CHECK_KEY = 'lastCheck';
var CREATED_AT_KEY = 'createdAt';
var UPDATE_INTERVAL_KEY = 'updateInterval';

module.exports = function(key) {
    var settingsCache = namedCacheFactory(key);

    function createSettingsObject(createdAt, lastCheck, updateInterval) {
        return {
            createdAt: createdAt,
            lastCheck: lastCheck,
            updateInterval: updateInterval
        };
    }

    function createDefaultSettings() {
        return createSettingsObject(Date.now(), new Date(1970, 0, 1, 0), 86400000);
    }

    function needsUpdate() {
        return Promise.all([
            settingsCache.get(LAST_CHECK_KEY),
            settingsCache.get(UPDATE_INTERVAL_KEY)
        ]).then(function(results) {
            var lastCheck = results[0];
            var updateInterval = results[1];

            return Date.now() - lastCheck > updateInterval;
        }).catch(function() {
            return true;
        });
    }

    function renewUpdateInterval(value) {
        return settingsCache.put(UPDATE_INTERVAL_KEY, value);
    }

    function renewLastCheck() {
        return settingsCache.put(LAST_CHECK_KEY, Date.now());
    }

    function getSettings() {
        return Promise.all([
            settingsCache.get(CREATED_AT_KEY),
            settingsCache.get(LAST_CHECK_KEY),
            settingsCache.get(UPDATE_INTERVAL_KEY)
        ]).then(function(results) {
            return createSettingsObject(results[0], results[1], results[2]);
        }).catch(function() {
            return createDefaultSettings();
        });
    }

    function saveSettings(createdAt, lastCheck, updateInterval) {
        return Promise.all([
            settingsCache.put(CREATED_AT_KEY, createdAt),
            settingsCache.put(LAST_CHECK_KEY, lastCheck),
            settingsCache.put(UPDATE_INTERVAL_KEY, updateInterval)
        ]).then(function() {
            return true;
        }).catch(function() {
            return false;
        });
    }

    return {
        needsUpdate: needsUpdate,
        getSettings: getSettings,
        saveSettings: saveSettings,
        renewLastCheck: renewLastCheck,
        renewUpdateInterval: renewUpdateInterval
    };
};
},{"../cache/named-cache":8}],
"32":[function(require,module,exports){
"use strict";

var jsonLoader = require('./json-loader');
var updateSettingsFactory = require('./update-settings');

function UpdateableJsonService(jsonUrlKey, updateSettingsKey) {
    this.__jsonUrlKey = jsonUrlKey;
    this.__updateSettings = updateSettingsFactory(updateSettingsKey);
}

UpdateableJsonService.prototype = {
    __load: function() {
        return jsonLoader.loadByKey(this.__jsonUrlKey);
    },
    __timestampChanged: function(json) {
        void 0;
        var timestamp = json.timestamp;

        return this.__updateSettings
            .getSettings()
            .then(function(settings) {
                return this.__updateSettings.renewLastCheck().then(function() {
                    void 0;
                    return settings.createdAt !== timestamp;
                });
            }.bind(this));
    },
    __renewUpdateSettings: function(json) {
        void 0;
        return this.__updateSettings.saveSettings(
            json.timestamp,
            Date.now(),
            json.update_period * 1000
        );
    },
    __update: function(json) {
        return Promise.reject(new Error('__update() method should be overridden'));
    },
    __loadAndUpdateIfChanged: function() {
        var self = this;

        return self.__load()
            .then(function(json) {
                void 0;
                return self.__timestampChanged(json).then(function(changed) {
                    if (!changed) {
                        void 0;
                        return;
                    }
                    void 0;
                    return self.__update(json).then(function() {
                        return self.__renewUpdateSettings(json);
                    });
                });
            });
    },
    __needsUpdateCheck: function() {
        return this.__updateSettings.needsUpdate();
    },
    updateIfNeeded: function() {
        var self = this;

        void 0;
        return self.__needsUpdateCheck().then(function(needsUpdate) {
            void 0;
            if (needsUpdate) {
                void 0;
                return self.__loadAndUpdateIfChanged().then(function() {
                    return true;
                });
            }

            void 0;
            return false;
        }).catch(function(err) {
            void 0;
            return false;
        });
    }
};

module.exports = UpdateableJsonService;
},{"./json-loader":26,"./update-settings":31}],
"33":[function(require,module,exports){
"use strict";

var Amigo = window.Amigo || { };

Amigo.Metric = Amigo.Metric || {
    create: function(params) {
        var instance = { };

        var createStub = function(key) {
            return function() {
                void 0;
                return null;
            };
        };

        for (var key in params) {
            if (params.hasOwnProperty(key)) {
                instance[key] = createStub(key);
            }
        }

        return Promise.resolve(instance);
    }
};

Amigo.Connect = Amigo.Connect || {
    create: function (id){

    },
    on: function (eventName, callback) {

    }
};

Amigo.OAuth = Amigo.OAuth || {
    create: function(network) {
        return {
            state: function() {
                return Promise.resolve('none');
            }
        };
    }
};

module.exports = Amigo;
},{}],
"34":[function(require,module,exports){
"use strict";

function getPageTitle(doc) {
    var titleTag = doc.querySelector('title');
    var metaTitleTag = doc.querySelector('meta[name="application-name"]');
    var result = '';

    if (metaTitleTag !== null) {
        result = metaTitleTag.attributes.content.nodeValue || '';
    }

    if (titleTag !== null) {
        result = titleTag.textContent || '';
    }

    return result.trim();
}

module.exports = {
    extract: function(doc) {
        var type, imageUrl;
        var pageTitle = getPageTitle(doc);
        var color = doc.querySelector('meta[name="msapplication-navbutton-color"]');
        var icons = doc.querySelectorAll('link[rel="favicon"], link[rel="shortcut icon"], link[rel="apple-touch-icon-precomposed"], link[rel="apple-touch-icon"]');

        if (icons.length > 0) {
            type = 'favicon';

            var iconArray = Array.prototype.slice.call(icons);

            var icon = iconArray.map(function(icon) {
                var attrs = icon.attributes;

                return {
                    rel: attrs.rel.nodeValue,
                    url: attrs.href.nodeValue,
                    size: attrs.sizes ? attrs.sizes.nodeValue : undefined
                };
            }).reduce(function(prev, next) {
                if (!prev && next) {
                    return next;
                }

                if (!prev.size && next.size) {
                    return next;
                }

                if (prev.size && !next.size) {
                    return prev;
                }

                if (!prev.size && !next.size) {
                    if (prev.rel.indexOf('apple-touch-icon') !== -1) {
                        return prev;
                    }

                    return next;
                }

                var prevSizeValue = parseInt(prev.size.toLowerCase().split('x')[0]);
                var nextSizeValue = parseInt(next.size.toLowerCase().split('x')[0]);

                return prevSizeValue > nextSizeValue ? prev : next;
            }, undefined);

            imageUrl = icon.url;
        }

        var meta = { };

        if (type) {
            meta.type = type;
        }

        if (imageUrl) {
            meta.imageUrl = imageUrl;
        }

        if (pageTitle) {
            meta.title = pageTitle;
        }

        if (color) {
            meta.color = color;
        }

        return meta;
    }
};
},{}],
"35":[function(require,module,exports){
"use strict";

var masterPlugin = require('./../master-plugin-wrapper');

var metric = masterPlugin.Metric.create({
    first_launch: {
        params: [ 'tileCount', 'imported', 'urlList' ]
    },

    tile_image_added: { // ok
        params: [ 'url', 'source' ]
    },

    open: { // ok
        params: [ 'tileCount', 'boardsCount', 'backgroundName', 'urlList', 'fullTileCount', 'tilesMode' ]
    },

    switch: {
        params: [ 'tileCount', 'boardsCount', 'board', 'urlList' ]
    },

    show_promo: { // ok
        params: [ 'bannerId' ]
    },

    add_tile_click: { // ok
        params: [ ]
    },

    browse_tiles_click: { // ok
        params: [ ]
    },

    tile_added: {
        params: [ 'url', 'board', 'addId' ]
    },

    tile_clicked: { // ok
        params: [ 'url', 'board' ]
    },

    tile_removed: { // ok
        params: [ 'url', 'board' ]
    },

    tile_moved: {
        params: [ 'url', 'indexOld', 'indexNew', 'boardOld', 'boardNew' ]
    },

    promo_clicked: { // ok
        params: [ 'bannerId' ]
    },

    promo_hidden: {
        params: [ 'bannerId' ]
    },

    notifications_opened: {
        params: [ 'notificationsCount' ]
    },

    notification_clicked: {
        params: [ 'bannerId' ]
    },

    game_tile_clicked: { // ok
        params: [ 'url' ]
    },

    showcase_tile_toggle: { // ok
        params: [ 'url', 'selected', 'category' ]
    },

    preset_dialog_show: {
        params: [ 'psi', 'openedBy' ]
    },

    preset_dialog_close: {
        params: [ 'psi', 'isApproved', 'openedBy' ]
    },

    search_example_click: {
        params: [ 'gp' ]
    },

    settings: {
        params: [ 'page' ]
    },

    own_theme_upload: {
        params: [ 'backgroundName' ]
    },

    themes_category_clicked: {
        params: [ 'categoryName' ]
    },

    theme_click: {
        params: [ 'backgroundName' ]
    },

    collections_category_clicked: {
        params: [ 'categoryName' ]
    }
}, "ntp");

module.exports = {
    bindParams: function(params, metricList) {
        metric = metric.bindParams(params, metricList);
    },
    addBeforeSendHandler: function(callback) {
        metric.beforeSend = callback;
    },
    removeBeforeSendHandler: function(callback) {
        metric.beforeSend.removeHandler(callback);
    },
    send: function(name, params) {
        var fn = metric[name];

        if (fn === undefined) {
            return Promise.resolve(null);
        }

        return fn.apply(null, params)
            .then(function(res) {
                return res;
            })
            .catch(function(err) {
                void 0;
                return null;
            });
    }
};
},{"./../master-plugin-wrapper":33}],
"36":[function(require,module,exports){
"use strict";

const persistence = require('./persistence');

const NOTIFICATIONS_KEY = 'notifications';
const MAX_NOTIFICATIONS_COUNT = 100;

function getNotifications() {
    return persistence.loadExt(NOTIFICATIONS_KEY);
}

function saveNotifications(notifications) {
    return persistence.save(NOTIFICATIONS_KEY, notifications.slice(0, MAX_NOTIFICATIONS_COUNT));
}

module.exports = {

    getData: getNotifications,
    saveData: saveNotifications
};
},{"./persistence":38}],
"37":[function(require,module,exports){
"use strict";

var proxy = require('./xhr-proxy');

module.exports = {
    get: function(url) {
        return proxy.load({ url: url, method: 'GET' }).then(function(res) {
            return new window.DOMParser().parseFromString(res, 'text/html');
        });
    }
};
},{"./xhr-proxy":72}],
"38":[function(require,module,exports){
"use strict";

var utils = require('./chrome-utils');
var memCache = require('mem-cache');
var chrome = require('../../common/factory/chrome-factory')();

function wrapWithMemCache(target) {
    var cache = new memCache({ timeout: 100 });

    return {
        save: function(key, value) {
            var dataObject = {};
            dataObject[key] = value;

            cache.set(key, dataObject); // Wrap value with object for consistency

            return target.save(key, value);
        },
        load: function(key) {
            var cachedValue = cache.get(key);

            if (cachedValue !== null) {
                return Promise.resolve(cachedValue);
            }

            return target.load(key).then(function(result) {
                cache.set(key, result);
                return result;
            });
        },
        loadExt: function(key) {
            return this.load(key).then(function(data) {
                return data.hasOwnProperty(key) ? data[key] : null;
            });
        },
        remove: function(key) {
            cache.remove(key);
            return target.remove(key);
        }
    };
}

var persistenceService = {
    save: function(key, value) {
        var saveObject = { };
        saveObject[key] = value;

        return utils.wrapChromeCallback(chrome.storage.local, 'set', saveObject);
    },
    load: function(key) {
        return utils.wrapChromeCallback(chrome.storage.local, 'get', key).then(function(res) {
            return res;
        });
    },
    remove: function(key) {
        return utils.wrapChromeCallback(chrome.storage.local, 'remove', key);
    }
};

module.exports = wrapWithMemCache(persistenceService);
},{"../../common/factory/chrome-factory":79,"./chrome-utils":13,"mem-cache":133}],
"39":[function(require,module,exports){
"use strict";

var cache = {
    'mail.ru': { image: 'mail.ru.png', title: 'mail.ru', url: 'https://mail.ru' },
    'my.mail.ru': { image: 'my.mail.ru.png', title: 'Мой Мир', url: 'http://my.mail.ru' },
    'ok.ru': { image: 'ok.ru.png', title: 'Одноклассники', url: 'http://ok.ru' },
    'vk.com': { image: 'vk.com.png', title: 'ВКонтакте', url: 'http://vk.com' },
    'vkontakte.ru': { image: 'vkontakte.ru.png', title: 'ВКонтакте', url: 'http://vkontakte.ru' },
    'odnoklassniki.ru': { image: 'ok.ru.png', title: 'Одноклассники', url: 'http://odnoklassniki.ru' },
    'twitter.com': { image: 'twitter.png', title: 'Twitter', url: 'https://twitter.com' },
    'facebook.com': { image: 'facebook.com.png', title: 'Facebook', url: 'https://www.facebook.com' },
    'kinogo.net': { image: 'kinogo.net.png', title: 'KinoGo.net', url: 'http://kinogo.net' },
    'youtube.com': { image: 'youtube.com.png', title: 'YouTube', url: 'https://youtube.com' },
    'news.mail.ru': { image: 'news.mail.ru.png', title: 'Новости Mail.ru', url: 'http://news.mail.ru' },
    'games.mail.ru': { image: 'games.mail.ru.png', title: 'Игры Mail.ru', url: 'http://games.mail.ru' },
    'cloud.mail.ru': { image: 'cloud.mail.ru.png', title: 'Облако Mail.ru', url: 'http://cloud.mail.ru' },
    'otvet.mail.ru': { image: 'otvet.mail.ru.png', title: 'Ответы@Mail.Ru', url: 'http://otvet.mail.ru' },
    'tanks.mail.ru': { image: 'tanks.mail.ru_game_unity.png', title: 'Ground Tanks War', url: 'http://tanks.mail.ru' },
    'wf.mail.ru': { image: 'wf.mail.ru.png', title: 'Warface', url: 'http://wf.mail.ru' },
    'sf.mail.ru': { image: 'sf.mail.ru.png', title: 'Skyforge', url: 'http://sf.mail.ru' },
    'sys.mail.ru': { image: 'sys.mail.ru.png', title: 'Sys.mail.ru', url: 'http://sys.mail.ru' },
    'dobro.mail.ru': { image: 'dobro.mail.ru.png', title: 'Добро Mail.ru', url: 'http://dobro.mail.ru' },
    'jira.mail.ru': { image: 'jira.mail.ru.png', title: 'Jira.mail.ru', url: 'https://jira.mail.ru' },
    'confluence.mail.ru': { image: 'confluence.mail.ru.png', title: 'Confluence.mail.ru', url: 'https://confluence.mail.ru' },
    'hr.corp.mail.ru': { image: 'hr.corp.mail.ru_irj_portal.png', title: 'HR-портал Mail.ru', url: 'https://hr.corp.mail.ru' },
    'https://sys.mail.ru/ideas': { image: 'sys.mail.ru.ideas.png', title: 'Идеи Mail.ru', url: 'https://sys.mail.ru/ideas' },
    'https://sys.mail.ru/blog': { image: 'sys.mail.ru.blog.png', title: 'Блог Mail.ru', url: 'https://sys.mail.ru/blog' },
    'instagram.com': { image: 'instagram.com.png', title: 'Instagram', url: 'http://instagram.com/' },
    'ask.fm': { image: 'ask.fm.png', title: 'Ask.fm', url: 'http://ask.fm/' },
    'fotostrana.ru': { image: 'fotostrana.ru.png', title: 'Фотострана', url: 'http://fotostrana.ru/' },
    'wikipedia.org': { image: 'wikipedia.org.png', title: 'Wikipedia', url: 'http://www.wikipedia.org/' }
};

var prefix = '../img/predefined/';

module.exports = {
    hasLocalImage: function(key) {
        return cache.hasOwnProperty(key);
    },
    getData: function(key) {
        var data = cache[key];

        if (data === undefined) {
            return null;
        }

        return {
            image: prefix + data.image,
            title: data.title,
            url: data.url
        };
    }
};
},{}],
"40":[function(require,module,exports){
"use strict";

const presetsJsonService = require('./json-services/presets-json-service');
const persistence = require('./persistence');
const arrayUtils = require('../../common/utils/array');
const objectUtils = require('../../common/utils/object-utils');
const asyncForEach = require('../../common/utils/async-foreach');
const chrome = require('../../common/factory/chrome-factory')();

const PresetsState = require('./../../common/models/presets-state');

const PRESETS_STATE_KEY = 'presets_state';
const PRESETS_HISTORY_KEY = 'presets_history';

const FEATURE_THEME = 'theme';
const FEATURE_TILES = 'tiles';

let presetsState;
let presetsHistory = null;

function createPresetsArrayFromPresetsString(presetsStr, feature) {
    if (!presetsStr) {
        return [];
    }

    let diffStr = presetsState.findDiff(presetsStr);
    const noDiff = diffStr.length === 0;

    if (noDiff) {
        if (presetsState.isFeatureApplied(feature)) {
            return [];
        } else {
            diffStr = presetsState.lastDiff;
        }
    } else {
        presetsState.changeState(presetsStr);
    }

    const presetsArray = diffStr.split(';').reverse();
    const uniqPresetsArray = arrayUtils.uniq(presetsArray, item => item);

    return uniqPresetsArray;
}

function getPresetListFromRegistry() {
    return new Promise(resolve => {
        if (!chrome.amigo) {
            return resolve('');
        }
        chrome.amigo.GetRegistryValue('PresetList', resolve);
    });
}


function getPresetListForFeature(feature) {
    const queue = [
        getPresetListFromRegistry()
    ];

    return Promise.all(queue).then(results => {
        return []
            .concat(results[0])
            .filter(el => (el !== '' && el !== null && el !== undefined))
            .join(';');
    }).then(presetsString => {
        return createPresetsArrayFromPresetsString(presetsString, feature);
    }).then(presetsArray => {
        savePresetsState();
        return presetsArray;
    });
}

function getMatchedPresets(matchFn, feature) {
    return getPresetListForFeature(feature).then(presetsList => {
        const matchPromises = presetsList.map(matchFn);

        return Promise.all(matchPromises).then(matchList => {
            const matchedPresets = presetsList.filter((presetId, index) => matchList[index] === true);
            saveHistory(matchedPresets);
            return matchedPresets;
        });
    });
}

function savePresetsState() {
    return persistence.save(PRESETS_STATE_KEY, presetsState.json());
}

function loadPresetsState() {
    return persistence.load(PRESETS_STATE_KEY).then(data => {
        const defaultPresetsState = {
            featureApplied: {
                theme: true,
                tiles: true
            }
        };
        const presetsStatesSource = data.hasOwnProperty(PRESETS_STATE_KEY) ? data[PRESETS_STATE_KEY] : defaultPresetsState;
        presetsState = new PresetsState(presetsStatesSource);

        return presetsState;
    });
}

function getHistory() {
    if (Array.isArray(presetsHistory)) {
        return Promise.resolve(presetsHistory);
    }

    return persistence.loadExt(PRESETS_HISTORY_KEY).then(history => {
        void 0;
        return Array.isArray(history) ? history : [];
    });
}

function saveHistory(newPresets) {
    if (newPresets.length === 0) {
        return Promise.resolve();
    }

    return getHistory().then(history => {
        const newHistory = arrayUtils.uniq(history.concat(newPresets), item => item);
        presetsHistory = newHistory;
        return persistence.save(PRESETS_HISTORY_KEY, newHistory);
    });
}


loadPresetsState();

module.exports = {
    getMatchedPresets() {
        return getMatchedPresets(presetsJsonService.matchesPreset);
    },
    getMatchedPresetsWithNotAppliedTiles() {
        return getMatchedPresets(presetsJsonService.matchesPreset, FEATURE_TILES);
    },
    getMatchedPresetsWithNotAppliedTheme() {
        return getMatchedPresets(presetsJsonService.matchesPreset, FEATURE_THEME);
    },
    getPresetsBoards(presetsList) {
        const tilesDataPromises = presetsList.map(presetId => {
            return presetsJsonService.getPresetTilesData(presetId).then(data => {
                return presetsJsonService.preparePresetTiles(data.tiles).then(() => data);
            });
        });

        return Promise.all(tilesDataPromises).then(results => {
           return results.reduce((prevBoardsArr, tilesData) => {
               const boards = [ ];
               const tiles = tilesData.tiles;

               for (let i = 0; i < tilesData.boardsCount; ++i) {
                   const boardTiles = tiles.splice(0, tilesData.tilesCount[i]);
                   boards[i] = { tiles: boardTiles };
               }

               return prevBoardsArr.concat(boards);
           }, [ ]);
        });
    },
    getPresetsTheme(presetsList) {
        let theme;

        return new Promise(resolve => {
            function callback(presetId, index, next) {
                presetsJsonService.getPresetTheme(presetId).then(presetTheme => {

                    if (objectUtils.isObject(presetTheme)) {
                        theme = presetTheme;
                        done();
                    } else {
                        next();
                    }
                }).catch(() => next());
            }

            function done() {
                resolve(theme);
            }

            asyncForEach(presetsList, callback, done);
        });
    },
    getPresetsInfo(presetsList) {
        return getHistory().then(presetsHistory => {
            return presetsJsonService.getPresetsInfo().then(presets => {
                if (Array.isArray(presetsList)) {
                    presets = presets.filter(preset => presetsList.includes(preset.id));
                }

                return presets.map(preset => {
                    return Object.assign({}, preset, {
                        alreadyApplied: presetsHistory.includes(preset.id)
                    });
                });
            });
        });
    },
    getPresetsData(presetsList) {
        return Promise.all([
            this.getPresetsInfo(presetsList),
            presetsJsonService.getCategories(),
            presetsJsonService.haveUpdates()
        ]).then(data => {
            return {
                presets: data[0],
                categories: data[1],
                haveUpdates: data[2]
            };
        });
    },
    getPromoContexts() {
        return getHistory().then(presetsList => {
            const promoPromises = presetsList.map(presetId => presetsJsonService.isPresetWithTargeting(presetId));
            return Promise.all(promoPromises).then(targetings => {
                void 0;
                return presetsList.filter((presetId, index) => targetings[index]);
            });
        });
    },
    markPresetsTilesApplied() {
        presetsState.applyFeature(FEATURE_TILES);
        return savePresetsState();
    },
    markPresetsThemeApplied() {
        presetsState.applyFeature(FEATURE_THEME);
        return savePresetsState();
    },
    getHistory,
    saveHistory
};
},{"../../common/factory/chrome-factory":79,"../../common/utils/array":109,"../../common/utils/async-foreach":110,"../../common/utils/object-utils":115,"./../../common/models/presets-state":92,"./json-services/presets-json-service":27,"./persistence":38}],
"41":[function(require,module,exports){
"use strict";

var hiddenPromoCache = require('./cache/named-cache')('hidden-promos');

module.exports = {
    hide: function(id) {
        return hiddenPromoCache.put(id, true);
    },
    show: function(id) {
        return hiddenPromoCache.remove(id);
    },
    isHidden: function(id) {
        return hiddenPromoCache
            .has(id)
            .catch(function() {
                return false;
            });
    }
};
},{"./cache/named-cache":8}],
"42":[function(require,module,exports){
"use strict";

const extensions = require('./extensions');
const historyService = require('./history');
const tilesJsonService = require('./json-services/tiles-json-service');
const SiteArrayBuilder = require('../../common/utils/site-array-builder');
const urlUtils = require('../../common/utils/url-utils');

const boardsService = require('./boards');
const TileType = require('../../common/models/tile-type');

const UPDATE_INTERVAL = 1000 * 3600 * 24;

function getPredefinedSites() {
    return tilesJsonService.getAll();
}

function getTopSites() {
    return historyService.getTopSites();
}

function getExtensions() {
    return extensions.getPredefinedExtensionsList();
}

function getBrowserHistoryForLastMonth() {
    return historyService.getHistoryForLastMonth().then(history => {
        return new SiteArrayBuilder().setSource(history).extractUniqueDomains().build();
    });
}

function getHistoryOrMailRuServices() {
    return getBrowserHistoryForLastMonth().then(results => {
        var expression = /^chrome-extension:\/\/diciddlabejpoaofdnmoamebeohoiobg|^https?:\/\/(www\.)?mail\.ru/i;

        return results.filter(item => !expression.test(item.url));
    });
}

function getRecommendedSites() {
    return Promise.all([
        getExtensions(),
        getTopSites(),
        getHistoryOrMailRuServices(),
        getPredefinedSites()
    ]).then(results => {
        const widgets = results[0];
        const topSites = results[1];
        const historyResults = results[2];
        const predefinedSites = results[3]
            .filter(a => a.priority > 0)
            .sort((a, b) => a.priority > b.priority ? -1 : 1)
            .concat(
            results[3]
                .filter(a => a.priority <= 0)
                .sort((a, b) => a.title.toLowerCase() < b.title.toLowerCase() ? -1 : 1)

        );

        function filterFn(site) {
            const siteHostname = urlUtils.getHostname(site.url);
            const siteIsDomain = urlUtils.isDomain(site.url);

            const index = predefinedSites.findIndex(item => {
                const itemHostname = urlUtils.getHostname(item.url);
                const itemIsDomain = urlUtils.isDomain(item.url);

                return (itemIsDomain && siteIsDomain) && (itemHostname === siteHostname);
            });

            return index > -1;
        }

        function filterWidgetsFn(site) {
            return !/^https?:\/\/(horo.mail.ru|pogoda.mail.ru)/gi.test(site.url);
        }

        return new SiteArrayBuilder()
            .setSource(historyResults)
            .filter(filterFn)
            .filterSiteList(topSites)
            .prepend(topSites)
            .filterSiteList(predefinedSites)
            .append(predefinedSites)
            .filter(filterWidgetsFn)
            .prepend(widgets)
            .build();
    });
}

let recommendations;
let timestamp;

function updateSites() {
    return getRecommendedSites().then(results => {
        recommendations = results;//associateRecommendationsWithTheirIndexesInSource(results);
        timestamp = Date.now();
        return recommendations;
    });
}

module.exports = {
    getSites() {
        if (recommendations) {
            const updateIsNeeded = (Date.now() - timestamp) > UPDATE_INTERVAL;

            if (updateIsNeeded) {
                updateSites();
            }

            return Promise.resolve(recommendations);
        }

        return updateSites();
    }
};
},{"../../common/models/tile-type":98,"../../common/utils/site-array-builder":117,"../../common/utils/url-utils":119,"./boards":2,"./extensions":17,"./history":20,"./json-services/tiles-json-service":30}],
"43":[function(require,module,exports){
"use strict";

var generator = require('./demo-site-generator');
var guid = require('../../common/utils/guid');

var recommendedSites = generator([
    { url: 'http://habrahabr.ru' },
    { url: 'http://vk.com' },
    { url: 'http://translate.google.com' },
    { url: 'http://google.com' },
    { url: 'http://facebook.com' },
    { url: 'http://odnoklassniki.ru' },
    { url: 'http://lenta.ru' },
    { url: 'http://twitter.com' },
    { url: 'http://tjournal.ru' },
    { url: 'http://reddit.com' },
    { url: 'http://techcrunch.com' },
    { url: 'http://bbc.co.uk' },
    { url: 'http://championat.com' },
    { url: 'http://4pda.ru' },
    { url: 'http://mail.ru' },
    { url: 'http://geektimes.com' },
    { url: 'http://meduza.io' },
    { url: 'http://9gag.com' }
]);

module.exports = {
    load: function() {
        return new Promise(function(resolve, reject) {
            setTimeout(function() {
                return resolve(recommendedSites);
            }, 100);
        });
    }
};
},{"../../common/utils/guid":113,"./demo-site-generator":16}],
"55":[function(require,module,exports){
"use strict";

var SpecialTileType = require('../../../common/special/special-tile-type');

function getWidgetSourceByType(type, options) {
    var source;

    switch(type) {
        case SpecialTileType.NEW_YEAR:
            source = {
                id: 'new-year',
                type: 'new-year',
                title: 'Фейерверк!'
            };
            break;
    }

    return source;
}

module.exports = {
    getSource: getWidgetSourceByType
};
},{"../../../common/special/special-tile-type":106}],
"56":[function(require,module,exports){
"use strict";

var customImageService = require('./tile-info-services/custom-image');
var metaService = require('./tile-info-services/meta');
var pageInfoService = require('./tile-info-services/page-info');
var faviconService = require('./tile-info-services/favicon');
var metrics = require('./metrics/metrics-service');

var merge = require('merge');
var urlUtils = require('../../common/utils/url-utils');
var colorUtils = require('./color-utils');

function sendMetrics(url, source) {
    return metrics.send('tile_image_added', [ url, source ]);
}

function saveMeta(key, meta) {
    return metaService.removeTemporary(key).then(function() {
        return metaService.save(key, meta);
    });
}

function getPredefinedInfoOrExtract(record) {
    if (record.entry.hasOwnProperty('imageInfo')) {
        var imageInfo = record.entry.imageInfo;
        if (imageInfo.background.a === 0) {
            return Promise.resolve({
                color: colorUtils.defaultIconBackground(),
                theme: 'light',
                border: false
            });
        }

        return Promise.resolve({
            color: colorUtils.makeRgba(imageInfo.background),
            theme: imageInfo.theme === 'light' ? 'dark' : 'light',
            border: false
        });
    }

    return customImageService.getInfo(record.dataUrl);
}

// Sites whose logo could not be found are not asked again for a day:
// otherwise every new tab repeats the same failing requests (404/401 in the console).
var MISSES_KEY = 'tile-info-misses';
var MISS_TTL = 24 * 60 * 60 * 1000;

function storageGet(key) {
    return new Promise(function(resolve) {
        try { chrome.storage.local.get(key, function(r) { resolve((r && r[key]) || {}); }); } catch (e) { resolve({}); }
    });
}

function recentMiss(url) {
    return storageGet(MISSES_KEY).then(function(misses) {
        return misses[url] && (Date.now() - misses[url] < MISS_TTL);
    });
}

function rememberMiss(url, failed) {
    return storageGet(MISSES_KEY).then(function(misses) {
        var now = Date.now();
        var changed = false;
        Object.keys(misses).forEach(function(key) {
            if (now - misses[key] >= MISS_TTL) { delete misses[key]; changed = true; }
        });
        if (failed && !misses[url]) { misses[url] = now; changed = true; }
        if (!failed && misses[url]) { delete misses[url]; changed = true; }
        if (!changed) { return; }
        return new Promise(function(resolve) {
            var data = {}; data[MISSES_KEY] = misses;
            chrome.storage.local.set(data, resolve);
        });
    }).catch(function() { });
}

// Магазин расширений Chrome закрыт для расширений: запрос всегда проваливается
var FORBIDDEN_HOSTS = /^(chrome\.google\.com|chromewebstore\.google\.com)$/i;
function isForbidden(url) {
    try { return FORBIDDEN_HOSTS.test(new URL(url).hostname); } catch (e) { return false; }
}

function getInfoOnce(url) {
    if (isForbidden(url)) {
        return metaService.getTemporary(url, { temporary: true });
    }
    return recentMiss(url).then(function(missed) {
        if (missed) {
            return metaService.getTemporary(url, { temporary: true });
        }
        return getInfoFromNetwork(url).then(function(result) {
            return rememberMiss(url, !!(result && result.temporary)).then(function() { return result; });
        });
    });
}

module.exports = {
    getInfo: function(url) { return getInfoOnce(url); }
};

function getInfoFromNetwork(url) {
    return (function(url) {
        void 0;

        var isDomain = urlUtils.isDomain(url);
        var hostname = urlUtils.getHostname(url);
        var cacheKey = isDomain ? hostname : url;

        return Promise.all([
            metaService.has(url),
            customImageService.has(url),
            faviconService.has(hostname)
        ]).then(function(results) {
            var hasCachedMeta = results[0];
            var hasCustomImage = results[1];
            var hasFavicon = results[2];

            void 0;

            if (hasCustomImage) {
                void 0;

                return customImageService.load(cacheKey)
                    .then(function(record) {
                        if (record.error) {
                            return record;
                        }

                        if (record.cached) {
                            return record;
                        }

                        return sendMetrics(url, 'stock')
                            .then(function() {
                                hasCachedMeta = false; // Override user meta flag (need to reload)
                            })
                            .then(function() {
                                return faviconService.remove(hostname).then(function() {
                                    return record;
                                });
                            });
                    })
                    .then(function(record) {
                        void 0;

                        if (record.error) {
                            void 0;

                            return metaService.getTemporary(url, { temporary: true, imageForUrl: true, customTile: true, title: record.entry.title });
                        }

                        if (record.isContentTile) { // For content tiles
                            void 0;
                            return { extendedInfo: merge({ title: record.entry.title }, record.entry.extendedInfo) };
                        }

                        if (hasCachedMeta) {
                            void 0;

                            return metaService.get(url).then(function(meta) {
                                void 0;
                                return merge({ image: record.dataUrl }, meta);
                            });
                        }

                        void 0;

                        return getPredefinedInfoOrExtract(record).then(function(customImageInfo) {
                            void 0;

                            var imageForUrl = !!record.imageForUrl;

                            var meta = merge({
                                favicon: false,
                                customTile: true,
                                imageForUrl: imageForUrl
                            }, customImageInfo);

                            if (isDomain || imageForUrl) {
                                void 0;
                                meta.title = record.entry.title;

                                return saveMeta(url, meta).then(function() {
                                    void 0;

                                    return merge({ image: record.dataUrl }, meta);
                                });
                            }

                            void 0;

                            return pageInfoService.getInfo(url).then(function(pageInfo) {
                                void 0;

                                meta.title = pageInfo.title;

                                return saveMeta(url, meta).then(function() {
                                    void 0;

                                    return merge({ image: record.dataUrl }, meta);
                                });
                            });
                        });
                    });
            }

            if (hasFavicon) {
                void 0;

                return faviconService.get(hostname).then(function(favicon) {
                    void 0;

                    if (hasCachedMeta) {
                        void 0;

                        return metaService.get(url).then(function(meta) {
                            void 0;
                            return (meta.tooSmall === true) ? meta : merge({ image: favicon.dataUrl }, meta);
                        });
                    }

                    void 0;

                    return Promise.all([
                        faviconService.getInfo(favicon.dataUrl),
                        pageInfoService.getInfo(url)
                    ]).then(function(results) {
                        void 0;

                        var faviconInfo = results[0];
                        var pageInfo = results[1];

                        return merge({
                            title: pageInfo.title,
                            favicon: true,
                            customTile: false,
                            imageForUrl: false
                        }, faviconInfo);
                    }).then(function(meta) {
                        return saveMeta(url, meta).then(function() {
                            void 0;
                            return (meta.tooSmall === true) ? meta : merge({ image: favicon.dataUrl }, meta);
                        });
                    });
                });
            }

            if (hasCachedMeta) {
                void 0;

                return metaService.get(url).then(function(meta) {
                    void 0;
                    return meta;
                });
            }

            void 0;

            return pageInfoService.getInfo(url).then(function(pageInfo) {
                void 0;

                if (pageInfo.hasOwnProperty('imageUrl')) { // Has favicon
                    void 0;

                    var faviconUrl = urlUtils.createCorrectUrl(pageInfo.imageUrl, hostname);

                    return faviconService.loadAndSave(faviconUrl, hostname)
                        .then(function(favicon) {
                            return sendMetrics(url, 'logo').then(function() {
                                return favicon;
                            });
                        })
                        .then(function(favicon) {
                            void 0;

                            return faviconService.getInfo(favicon.dataUrl)
                                .then(function(info) {
                                    void 0;
                                    return merge({ title: pageInfo.title, favicon: true }, info);
                                })
                                .then(function(meta) {
                                    return saveMeta(url, meta).then(function() {
                                        void 0;
                                        return (meta.tooSmall === true) ? meta : merge({ image: favicon.dataUrl }, meta);
                                    });
                                });
                        });
                }

                void 0;

                var additionalParams = { temporary: true, title: pageInfo.title };

                return metaService.getTemporary(url, additionalParams)
                    .then(function(tempMeta) {
                        return sendMetrics(url, 'blank').then(function() {
                            return tempMeta;
                        });
                    })
                    .then(function(tempMeta) {
                        void 0;
                        return tempMeta;
                    });
            });
        }).catch(function(err) {
            void 0;
            return metaService.getTemporary(url, { temporary: true  });
        });
    })(url);
}
},{"../../common/utils/url-utils":119,"./color-utils":14,"./metrics/metrics-service":35,"./tile-info-services/custom-image":60,"./tile-info-services/favicon":63,"./tile-info-services/meta":64,"./tile-info-services/page-info":65,"merge":134}],
"57":[function(require,module,exports){
"use strict";

var urlUtils = require('../../../../common/utils/url-utils');
var jsonService = require('../../json-services/tiles-json-service');
var localImages = require('../../predefined-images');
var promoImages = require('../promo-image');
var presetImages = require('../preset-image');
var imageCache = require('../../cache/image-cache');

function hasCached(url) {
    return get(url)
        .then(function(data) {
            return imageCache.has(data.entry.url);
        })
        .catch(function() {
            return false;
        });
}

function hasCustom(url) {
    return jsonService.hasImage(url).then(function(hasImage) {
        if (hasImage) {
            return true;
        }

        var hostname = urlUtils.getHostname(url);

        return jsonService.hasImage(hostname);
    });
}

function hasLocal(url) {
    var hostname = urlUtils.getHostname(url);

    return localImages.hasLocalImage(url) || localImages.hasLocalImage(hostname);
}

function hasPromo(url) {
    return promoImages.has(url);
}

function hasPreset(url) {
    return presetImages.has(url).then(function(hasImage) {
        if (hasImage) {
            return true;
        }

        var hostname = urlUtils.getHostname(url);

        return presetImages.has(hostname);
    });
}

function has(url) {
    return Promise.all([ hasCustom(url), hasLocal(url), hasPromo(url), hasPreset(url) ]).then(function(res) {
        var hasCustom = res[0];
        var hasLocal = res[1];
        var hasPromo = res[2];
        var hasPreset = res[3];

        return hasCustom || hasLocal || hasPromo || hasPreset;
    });
}

function getCustom(url) {
    var hostname = urlUtils.getHostname(url);

    return presetImages.get(url).then(function(entry) {
        return {
            entry: entry,
            imageForUrl: true
        };
    }).catch(function() {
        return promoImages.get(url).then(function(entry) {
            return {
                entry: entry,
                imageForUrl: true
            };
        });
    }).catch(function() {
        return jsonService.getImage(url).then(function(entry) {
            return {
                entry: entry,
                imageForUrl: true
            };
        });
    }).catch(function() {
        return presetImages.get(hostname).then(function(entry) {
            return {
                entry: entry,
                imageForUrl: false
            };
        });
    }).catch(function() {
        return jsonService.getImage(hostname).then(function(entry) {
            return {
                entry: entry,
                imageForUrl: false
            };
        });
    });
}

function getLocal(url) {
    var entry = localImages.getData(url);

    if (entry !== null) {
        return Promise.resolve({ entry: entry, imageForUrl: true });
    }

    var hostname = urlUtils.getHostname(url);
    entry = localImages.getData(hostname);

    if (entry !== null) {
        return Promise.resolve({ entry: entry, imageForUrl: false });
    }

    return Promise.reject(new Error('Local image not found for ', url));
}

function get(url) {
    return getCustom(url).catch(function() {
        return getLocal(url);
    });
}

module.exports = {
    hasCached: hasCached,
    hasLocal: hasLocal,
    hasCustom: hasCustom,
    getLocal: getLocal,
    getCustom: getCustom,
    has: has,
    get: get
};
},{"../../../../common/utils/url-utils":119,"../../cache/image-cache":6,"../../json-services/tiles-json-service":30,"../../predefined-images":39,"../preset-image":66,"../promo-image":67}],
"58":[function(require,module,exports){
"use strict";

var imageUtils = require('../../../../common/utils/image-utils');
var colorUtils = require('../../color-utils');

function extract(dataUrl) {
    return imageUtils.extractTopLeftPixelColor(dataUrl).then(function(colorObj) {
        if (colorObj.a === 0.0) {
            colorObj = colorUtils.defaultIconBackgroundObject();
        }

        return {
            color: colorUtils.makeRgba(colorObj),
            theme: colorUtils.getTheme(colorObj),
            border: false//colorUtils.needsBorder(colorObj)
        };
    });
}

module.exports = {
    extract: extract
};
},{"../../../../common/utils/image-utils":114,"../../color-utils":14}],
"59":[function(require,module,exports){
"use strict";

var imageCache = require('../../cache/image-cache');
var imageLoader = require('../../image-loader');

function checkCustomImageInCache(key) {
    return imageCache.get(key);
}

function loadImage(url) {
    return imageLoader.loadAndConvertToDataUrl(url);
}

function saveCustomImageToCache(key, value) {
    return imageCache.put(key, value);
}

function load(entry) {
    return checkCustomImageInCache(entry.url)
        .then(function(dataUrl) {
            return { cached: true, dataUrl: dataUrl };
        })
        .catch(function() {
            return loadImage(entry.image).then(function(dataUrl) {
                return saveCustomImageToCache(entry.url, dataUrl).then(function() {
                    return { cached: false, dataUrl: dataUrl };
                });
            });
    });
}

module.exports = {
    load: load,
    loadUrl: loadImage,
    saveToCache: saveCustomImageToCache
};
},{"../../cache/image-cache":6,"../../image-loader":22}],
"60":[function(require,module,exports){
"use strict";

var customImageDataExtractor = require('./custom-image-data-extractor');
var customImageLoader = require('./custom-image-loader');
var customImageChecker = require('./custom-image-checker');

var merge = require('merge');

function loadImage(entry) {
    return customImageLoader.load(entry).then(function(customImage) {
        void 0;
        return customImage;
    });
}

function loadImageUrl(imageUrl) {
    return customImageLoader.loadUrl(imageUrl);
}

function getCustom(key) {
    return customImageChecker.getCustom(key);
}

function getLocal(key) {
    return customImageChecker.getLocal(key);
}

function info(dataUrl) {
    return customImageDataExtractor.extract(dataUrl);
}

function load(url) {
    return getCustom(url)
        .then(function(record) {
            void 0;
            if (record.entry.hasOwnProperty('extendedInfo')) {
                return merge({ isContentTile: true }, record);
            }

            return loadImage(record.entry)
                .then(function(image) {
                    void 0;
                    return merge(image, record);
                });
        })
        .catch(function(err) {
            return getLocal(url).then(function(record) {
                void 0;
                return loadImage(record.entry).then(function(image) {
                    void 0;
                    return merge(image, record);
                });
            });
        });
}

function has(url) {
    return customImageChecker.has(url);
}

function hasCached(url) {
    return customImageChecker.hasCached(url);
}

function save(key, dataUrl) {
    return customImageLoader.saveToCache(key, dataUrl);
}

module.exports = {
    loadImageUrl: loadImageUrl,
    load: load,
    has: has,
    hasCached: hasCached,
    getInfo: info,
    save: save
};
},{"./custom-image-checker":57,"./custom-image-data-extractor":58,"./custom-image-loader":59,"merge":134}],
"61":[function(require,module,exports){
"use strict";

var colorUtils = require('../../color-utils');
var imageUtils = require('../../../../common/utils/image-utils');

function extract(dataUrl) {
    return imageUtils.getImageDimensions(dataUrl).then(function(dimensions) {
        var MIN_SIZE = 48;
        var tooSmall = dimensions.width < MIN_SIZE && dimensions.height < MIN_SIZE;
        var isSquare = dimensions.width === dimensions.height;

        if (tooSmall) {
            return imageUtils.extractDominantColor(dataUrl).then(function(colorObj) {
                return {
                    tooSmall: true,
                    color: colorUtils.makeRgb(colorObj),
                    theme: colorUtils.getTheme(colorObj, true),
                    border: false
                };
            });
        }

        return {
            tooSmall: false,
            color: colorUtils.defaultIconBackground(),
            theme: 'dark',
            border: false,
            square: isSquare
        };
    });
}

module.exports = {
    extract: extract
};
},{"../../../../common/utils/image-utils":114,"../../color-utils":14}],
"62":[function(require,module,exports){
"use strict";

var urlUtils = require('../../../../common/utils/url-utils');
var imageUrlChecker = require('../../image-checker');

function attemptToFindFaviconsForUrl(url) {
    var baseUrl = urlUtils.getBaseUrl(url);

    var urls = [
        baseUrl.concat('/apple-touch-icon.png'),
        baseUrl.concat('/favicon.ico')
    ];

    var batch = urls.map(function(url) {
        return imageUrlChecker.check(url);
    });

    return Promise
        .all(batch)
        .then(function(results) {
            var index = results.findIndex(function(value) { return value; });

            if (index === -1) {
                throw new Error('Favicon not found');
            }

            return urls[index];
        });
}

module.exports = {
    find: attemptToFindFaviconsForUrl
};
},{"../../../../common/utils/url-utils":119,"../../image-checker":21}],
"63":[function(require,module,exports){
"use strict";

var imageLoader = require('../../image-loader');
var faviconCache = require('../../cache/favicon-cache');

var faviconFinder = require('./favicon-finder');
var faviconDataExtractor = require('./favicon-data-extractor');

function has(key) {
    return faviconCache.has(key);
}

function loadAndSave(url, key) {
    return imageLoader.loadAndConvertToDataUrl(url).then(function(dataUrl) {
        var data = { icon: dataUrl }; // Compatibility with old versions
        return faviconCache.put(key, data).then(function() {
            return { dataUrl: dataUrl };
        });
    });
}

function getInfo(dataUrl) {
    return faviconDataExtractor.extract(dataUrl);
}

function findFavicon(url) {
    return faviconFinder.find(url);
}

function getCached(key) {
    return faviconCache.get(key).then(function(data) {
        return { dataUrl: data.icon };
    });
}

function remove(key) {
    return faviconCache.remove(key);
}

module.exports = {
    has: has,
    loadAndSave: loadAndSave,
    get: getCached,
    remove: remove,
    getInfo: getInfo,
    findFavicon: findFavicon
};
},{"../../cache/favicon-cache":5,"../../image-loader":22,"./favicon-data-extractor":61,"./favicon-finder":62}],
"64":[function(require,module,exports){
"use strict";

var merge = require('merge');
var metaCache = require('../../cache/meta-cache');
var tempMetaCache = require('../../cache/temp-meta-cache');

var colorUtils = require('../../color-utils');

function has(key) {
    return metaCache.has(key);
}

function get(key) {
    return metaCache.get(key);
}

function save(key, value) {
    return metaCache.put(key, value);
}

function getTemporary(key, params) {
    return tempMetaCache.has(key)
        .then(function(hasTemporary) {
            if (hasTemporary) {
                return tempMetaCache.get(key);
            }

            var colorObj = colorUtils.randomColorFromDefaultPalette();

            var theme = colorUtils.getTheme(colorObj);
            var color = colorUtils.makeRgba(colorObj);
            var needsBorder = false;

            var meta = {
                color: color,
                theme: theme,
                border: needsBorder
            };

            return tempMetaCache.put(key, meta).then(function() {
                return meta;
            });
        })
        .then(function(meta) {
            return merge(params, meta);
        });
}

function removeTemporary(key) {
    return tempMetaCache.remove(key);
}

module.exports = {
    has: has,
    get: get,
    save: save,
    removeTemporary: removeTemporary,
    getTemporary: getTemporary
};
},{"../../cache/meta-cache":7,"../../cache/temp-meta-cache":12,"../../color-utils":14,"merge":134}],
"65":[function(require,module,exports){
"use strict";

var merge = require('merge');
var favicon = require('../favicon');
var pageLoader = require('../../page-loader');
var metaExtractor = require('../../meta-extractor');

function getInfo(url) {
    return pageLoader.get(url)
        .then(function(doc) {
            return metaExtractor.extract(doc);
        })
        .then(function(meta) {
            if (meta.hasOwnProperty('imageUrl')) { // Image found in page
                // relative links (e.g. "img/icon.png") are resolved against the page, not taken for a host name
                try { meta.imageUrl = new URL(meta.imageUrl, url).href; } catch (e) { }
                return meta;
            }

            return favicon.findFavicon(url)
                .then(function(faviconUrl) {
                    return merge({ imageUrl: faviconUrl }, meta);
                })
                .catch(function() { // Favicon not found
                    return meta;
                });
        });
}

module.exports = {
    getInfo: getInfo
};
},{"../../meta-extractor":34,"../../page-loader":37,"../favicon":63,"merge":134}],
"66":[function(require,module,exports){
"use strict";

var presetImages = require('../../cache/preset-image-cache');

function has(url) {
    return presetImages.has(url);
}

function get(url) {
    return presetImages.get(url);
}

function save(url, entry) {
    return presetImages.put(url, entry);
}

module.exports = {
    has: has,
    get: get,
    save: save
};
},{"../../cache/preset-image-cache":9}],
"67":[function(require,module,exports){
"use strict";

var promoImages = require('../../cache/promo-image-cache');

function has(url) {
    return promoImages.has(url);
}

function get(url) {
    return promoImages.get(url);
}

function save(url, entry) {
    return promoImages.put(url, entry);
}

module.exports = {
    has: has,
    get: get,
    save: save
};
},{"../../cache/promo-image-cache":10}],
"68":[function(require,module,exports){
"use strict";

var proxy = require('./xhr-proxy');

module.exports = {
    check: function(url) {
        return new Promise(function(resolve, reject) {
            proxy.load({ url: url,  method: 'GET', headers: { Range: 'bytes=0-1' } }, true).then(resolve).catch(reject);
        });
    }
};
},{"./xhr-proxy":72}],
"69":[function(require,module,exports){
"use strict";

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function createCorrectUrl(url, hostname) {
    if (url.match(/^https?:\/\/(www[0-9]?\.)?(.[^/:]+)/i)) {
        return url;
    }

    if (url.match(/^\/\/(www[0-9]?\.)?(.[^/:]+)/i)) {
        return 'http:'.concat(url);
    }

    if (url.match(/^(.+\.\w{2,5}\/.+)/i)) {
        return 'http://'.concat(url);
    }

    if (url.substr(0, 1) !== '/') {
        url = '/'.concat(url);
    }

    return 'http://'.concat(hostname).concat(url);
}

function isPromise(value) {
    return (value && value.hasOwnProperty('then') && (typeof value.then === 'function'));
}

function proxyPromiseResult(fn) {
    return function() {
        const args = arguments;
        const result = fn();
        if (isPromise(result)) {
            return result.then(function() { return args; });
        }
        return args[0]; // Promise.then() always accepts a single argument
    };
}

module.exports = {
    randomInt: randomInt,
    isPromise: isPromise,
    proxyPromiseResult: proxyPromiseResult,
    createCorrectUrl: createCorrectUrl
};
},{}],
"70":[function(require,module,exports){
"use strict";

var generator = require('./demo-site-generator');

function getVbSites() {
    var bookmark_keys = [];
    for (var key in localStorage) {
        if (localStorage.hasOwnProperty(key)) {
            if (key.indexOf('visual-bookmarks.bookmark_') >= 0) {
                bookmark_keys.push(key);
            }
        }
    }

    var sites = [];
    bookmark_keys.forEach(function(key) {
        var bookmark = JSON.parse(localStorage.getItem(key));
        sites.push({
            url: bookmark.url,
            title: bookmark.title,
            index: bookmark.index
        });
    });

    return sites.sort(function(a, b) {
        return a.index < b.index;
    });
}

module.exports = {
    load: function() {
        return new Promise(function(resolve, reject) {
            setTimeout(function() {
                return resolve(generator(getVbSites()));
            }, 100);
        });
    }
};
},{"./demo-site-generator":16}],
"71":[function(require,module,exports){
"use strict";

var TileType = require('../../common/models/tile-type');
var MediaTileType = require('../../common/constants/media-tiles-types');
var extensionIds = require('./../../common/constants/extension-ids');

var specialWidgets = require('./special/special-widgets');

function getWidgetSourceByType(type, options) {
    var source;

    switch(type) {
        case TileType.EMAIL:
            source = {
                type: TileType.EMAIL,
                title: 'Почта Mail.ru',
                url: 'https://e.mail.ru',
                smallImageUrl: 'img/extensions/mail-small.png',
                mediumImageUrl: 'img/extensions/mail-medium.png',
                largeImageUrl: 'img/extensions/mail-large.png'
            };
            break;

        case TileType.WEATHER:
            source = {
                type: TileType.WEATHER,
                title: 'Погода',
                url: 'https://www.google.com/search?q=%D0%BF%D0%BE%D0%B3%D0%BE%D0%B4%D0%B0'
            };
            break;

        case TileType.CURRENCY:
            source = {
                type: TileType.CURRENCY,
                title: 'Курсы валют',
                url: 'https://www.google.com/search?q=%D0%BA%D1%83%D1%80%D1%81+%D0%B2%D0%B0%D0%BB%D1%8E%D1%82'
            };
            break;

        case TileType.HORO:
            source = {
                type: TileType.HORO,
                title: 'Гороскоп',
                url: 'https://horo.mail.ru/prediction/today/',
                smallImageUrl: 'img/extensions/horo-small.png',
                mediumImageUrl: 'img/extensions/horo-medium.png',
                largeImageUrl: 'img/extensions/horo-large.png'
            };
            break;

        case TileType.MUSIC:
            options = options || { hasApp: true };
            source = {
                type: TileType.MUSIC,
                title: 'Музыка',
                isApp: options.hasApp === true,
                smallImageUrl: 'img/extensions/music-small.png',
                mediumImageUrl: 'img/extensions/music-medium.png',
                largeImageUrl: 'img/extensions/music-large.png'
            };
            break;
        case TileType.SHOWCASE:
            source = {
                type: TileType.SHOWCASE,
                title: 'Игры'
            };
            break;
        case MediaTileType.RECIPES:
            source = {
                type: TileType.MEDIA,
                mediaType: MediaTileType.RECIPES,
                title: 'Рецепты',
                mainColor: '#FF2D54',
                url: 'https://lady.mail.ru/cookery/',
                apiUrl: '',
                className: 'recipes-tile',
                titleImageUrl: 'img/recipes.svg'
            };
            break;
        case MediaTileType.HITECH:
            source = {
                type: TileType.MEDIA,
                mediaType: MediaTileType.HITECH,
                title: 'hi-tech@mail.ru',
                mainColor: '#5856D6',
                url: 'https://hi-tech.mail.ru/news/',
                apiUrl: '',
                className: 'hitech-tile',
                titleImageUrl: 'img/hitech.svg'
            };
            break;
        default:
            source = specialWidgets.getSource(type);
    }

    if (!source) {
        source = {
            type: TileType.SITE,
            title: 'mail.ru',
            url: 'http://mail.ru'
        };
    }

    return source;
}

module.exports = {
    getSource: getWidgetSourceByType
};
},{"../../common/constants/media-tiles-types":74,"../../common/models/tile-type":98,"./../../common/constants/extension-ids":73,"./special/special-widgets":55}],
"72":[function(require,module,exports){
"use strict";

var xhr = require('xhr');

var LIMIT = 5;

function Buffer(handler) {
    var queue = [ ];

    function run() {
        handler(queue.shift(), function() {
            if (queue.length > 0) {
                setTimeout(run, 100);
            }
        });
    }

    this.append = function(task) {
        queue.push(task);

        if (queue.length < LIMIT) {
            run();
        }
    };
}

function Task(options, callback) {
    this.options = options;
    this.callback = callback;
}

function taskHandler(task, callback) {
    xhr(task.options, function(err, res, body) {
        task.callback(err, res, body);
        callback();
    });
}

var buffer = new Buffer(taskHandler);

module.exports = {
    load: function(options, fullResponse) {
        return new Promise(function(resolve, reject) {
            buffer.append(new Task(options, function(err, res/*, body*/) {
                if (err) {
                    void 0;
                    return reject(err);
                }

                if (fullResponse === true) {
                    return resolve(res);
                }

                resolve(res.response);
            }));
        });
    }
};

},{"xhr":143}],
"73":[function(require,module,exports){
"use strict";

module.exports = {
    MUSIC_EXT: 'edkeelajlcgdekcgnfbchhlfgdhngiff',
    MUSIC_APP: 'mbipmajmbfjakbcfnjdldckninlnmhoe',
    MASTER_PLUGIN: '',
    SOCIAL_PLUGIN: 'diciddlabejpoaofdnmoamebeohoiobg',
    MAIL_CHECKER_EXT: 'kgkggmpkealihpbjpdmcblcplljamohl',
    MAIL_CHECKER_APP: 'hlnkhcccfccipjdgeddoifmlognfajdp',
    CLOUD: 'igcpckodfphkhippbghgobbfajdfooii',
    SHARING: 'hfpahoblpjopcfnlokmndooidiinhiie'
};
},{}],
"74":[function(require,module,exports){
module.exports = {
    RECIPES: 'recipes',
    HITECH: 'hitech'
};
},{}],
"75":[function(require,module,exports){
module.exports = {
    VK: 'vk',
    MM: 'mm',
    OK: 'ok',
    TW: 'tw'
};
},{}],
"77":[function(require,module,exports){
"use strict";

const chrome = require('../factory/chrome-factory')();

module.exports = {
    RFR_KEY: 'rfr',
    FR_KEY: 'fr',
    PRODUCT_ID_KEY: 'product_id',

    FR_VALUE: null,

};
},{"../factory/chrome-factory":79}],
"78":[function(require,module,exports){
// name of mode should be equal to name of property in root object
module.exports = {
    small: {
        name: 'small',
        maxCount: 24,
        title: 'Маленький',
        image: 'img/tiles-settings/mode-small.svg'
    },
    medium: {
        name: 'medium',
        maxCount: 12,
        title: 'Средний',
        image: 'img/tiles-settings/mode-medium.svg'
    },
    large: {
        name: 'large',
        maxCount: 8,
        title: 'Большой',
        image: 'img/tiles-settings/mode-large.svg'
    },
    mix: {
        name: 'mix',
        maxCount: 24,
        title: 'Смешанный',
        image: 'img/tiles-settings/mode-mix.svg'
    }
};
},{}],
"79":[function(require,module,exports){
"use strict";

module.exports = function() {
    return window.chrome;
};
},{}],
"80":[function(require,module,exports){
"use strict";

module.exports = function() {
    return window.localStorage;
};
},{}],
"81":[function(require,module,exports){
"use strict";

const SiteTile = require('../models/decorated-site-tile');
const MusicTile = require('../models/music-tile');
const CurrencyTile = require('../models/currency-tile');
const WeatherTile = require('../models/weather-tile');
const HoroTile = require('../models/horo-tile');
const PromoTile = require('../models/promo-tile');
const EmailTile = require('../models/email-tile');
const ShowcaseTile = require('../models/showcase-tile');
const MediaTile = require('../models/media-tile');
const BlankTile = require('../models/blank-tile');
const TileType = require('../models/tile-type');
const urlUtils = require('../utils/url-utils');

const socialService = require('../services/social-service');
const specialTileFactory = require('./../special/special-tile-factory');

module.exports = {
    create(source) {
        source = source || {
            type: TileType.SITE,
            title: 'mail.ru',
            url: 'http://mail.ru'
        };

        let tile;

        function createSiteTileExcludingWidgets(source) {
            const url = source.url;
            const isDomain = urlUtils.isDomain(url);

            if (!isDomain) {
                return new SiteTile(source);
            }

            if (/^https?:\/\/horo.mail.ru/gi.test(url)) {
                return new HoroTile(source);
            }

            if (/^https?:\/\/e.mail.ru/gi.test(url)) {
                return new EmailTile(source);
            }

            if (/^https?:\/\/pogoda.mail.ru/gi.test(url)) {
                return new WeatherTile(source);
            }

            return new SiteTile(source);
        }

        function createSocialTile(source) {
            const socialInfo = socialService.getSocialInfoForUrl(source.url);
            if (socialInfo) {
                source.extendedInfo = Object.assign({}, socialInfo, {
                    type: 'social'
                });
                return new SiteTile(source);
            }

            return undefined;
        }

        switch (source.type) {
            case TileType.PROMO:
                tile = new PromoTile(source);
                break;
            case TileType.EMAIL:
                tile = new EmailTile(source);
                break;
            case TileType.MUSIC:
                tile = new MusicTile(source);
                break;
            case TileType.CURRENCY:
                tile = new CurrencyTile(source);
                break;
            case TileType.WEATHER:
                tile = new WeatherTile(source);
                break;
            case TileType.HORO:
                tile = new HoroTile(source);
                break;
            case TileType.SHOWCASE:
                tile = new ShowcaseTile(source);
                break;
            case TileType.MEDIA:
                tile = new MediaTile(source);
                break;
            case TileType.BLANK:
                tile = new BlankTile(source);
                break;
            case TileType.SITE:
                tile = createSiteTileExcludingWidgets(source);
                break;
            default:
                tile = specialTileFactory.create(source) || createSocialTile(source) || createSiteTileExcludingWidgets(source);
        }

        return tile;
    }
};
},{"../models/blank-tile":83,"../models/currency-tile":84,"../models/decorated-site-tile":85,"../models/email-tile":86,"../models/horo-tile":89,"../models/media-tile":90,"../models/music-tile":91,"../models/promo-tile":93,"../models/showcase-tile":94,"../models/tile-type":98,"../models/weather-tile":99,"../services/social-service":101,"../utils/url-utils":119,"./../special/special-tile-factory":105}],
"82":[function(require,module,exports){
"use strict";

const guid = require('../utils/guid');
const TileType = require('./tile-type');
const urlUtils = require('./../utils/url-utils');

class Tile {
    constructor(source) {
        this._id = source.hasOwnProperty('id') ? source.id : guid();
        this._type = source.type || TileType.DEFAULT;
        this._dragOptions = { };
    }

    get id() {
        return this._id;
    }

    get type() {
        return this._type;
    }

    get displayType() {
        return this._type;
    }

    get custom() {
        return this._custom;
    }

    get dragOptions() {
        return this._dragOptions;
    }

    set dragOptions(options) {
        this._dragOptions = options;
    }

    compare(tileInfo) {
        tileInfo = tileInfo || {};

        if (this.type !== TileType.SITE && this.type === tileInfo.type) {
            return true;
        }

        if (this.type === TileType.SITE && tileInfo.type === TileType.SITE && tileInfo.url != null) {
            const tileUrl = this.url;
            const tileIsDomain = urlUtils.isDomain(tileUrl);
            const tileHostname = urlUtils.getHostname(tileUrl);

            if (tileInfo.isDomain && tileIsDomain) {
                return tileHostname === tileInfo.hostname;
            }

            return urlUtils.compare(tileInfo.url, tileUrl);
        }

        return this.id === tileInfo.id;
    }

    json() {
        return {
            id: this.id,
            type: this.type
        };
    }

    updateId(value) {
        this._id = value; // Temporary method to eliminate duplicate id's in user's boards
    }
}

module.exports = Tile;
},{"../utils/guid":113,"./../utils/url-utils":119,"./tile-type":98}],
"83":[function(require,module,exports){
"use strict";

const TileType = require('./tile-type');
const BaseTile = require('./base-tile');

class BlankTile extends BaseTile {
    constructor(source) {
        super(source);
        this._type = TileType.BLANK;
    }
}

module.exports = BlankTile;
},{"./base-tile":82,"./tile-type":98}],
"84":[function(require,module,exports){
"use strict";

const BaseTile = require('./base-tile');
const TileType = require('./tile-type');

class CurrencyTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.CURRENCY;
        this._url = source.url || '';
        this._title = source.title || '';
        this._defaultImage = source.defaultImage || '/img/no-int-big-black.png';
    }

    get title() {
        return this._title;
    }

    get url() {
        return this._url;
    }

    get defaultImage() {
        return this._defaultImage;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            url: this.url,
            defaultImage: this.defaultImage
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = CurrencyTile;

},{"./base-tile":82,"./tile-type":98}],
"85":[function(require,module,exports){
"use strict";

const SiteTile = require('./site-tile');
const TileType = require('./tile-type');

class DecoratedSiteTile extends SiteTile {
    constructor(source) {
        super(source);

        this._type = TileType.SITE;
        this._meta = source.meta || null;
    }

    get meta() {
        return this._meta;
    }

    get hasMeta() {
        return this._meta !== null;
    }

    setMeta(value) {
        this._meta = value;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            meta: this.meta
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = DecoratedSiteTile;
},{"./site-tile":95,"./tile-type":98}],
"86":[function(require,module,exports){
"use strict";

const TileType = require('./tile-type');
const BaseTile = require('./base-tile');

class EmailTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.EMAIL;
        this._isApp = source.isApp === true;
        this._url = 'http://e.mail.ru';
        this._title = source.title || '';
    }

    get title() {
        return this._title;
    }

    get url() {
        return this._url;
    }

    get isApp() {
        return this._isApp;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            url: this.url,
            isApp: this.isApp
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = EmailTile;
},{"./base-tile":82,"./tile-type":98}],
"87":[function(require,module,exports){
"use strict";

module.exports = {
    COUNT: 'count',
    TIME: 'time',
    DEFAULT: 'default'
};
},{}],
"88":[function(require,module,exports){
"use strict";

module.exports = {
    HINT: 'hint',
    ONBOARDING: 'onboarding',
    DEFAULT: 'default'
};
},{}],
"89":[function(require,module,exports){
"use strict";

const BaseTile = require('./base-tile');
const TileType = require('./tile-type');

class HoroTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.HORO;
        this._url = 'http://horo.mail.ru';
        this._title = source.title || '';
        this._defaultImage = source.defaultImage || '/img/no-int-big-white.png';
    }

    get title() {
        return this._title;
    }

    get url() {
        return this._url;
    }

    get defaultImage() {
        return this._defaultImage;
    }

    setUrl(url) {
        this._url = url;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            url: this.url,
            defaultImage: this.defaultImage
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = HoroTile;

},{"./base-tile":82,"./tile-type":98}],
"90":[function(require,module,exports){
"use strict";

const urlUtils = require('../../common/utils/url-utils');
const DecoratedSiteTile = require('./decorated-site-tile');
const TileType = require('./tile-type');

class MediaTile extends DecoratedSiteTile {
    constructor(source) {
        super(source);

        this._type = TileType.MEDIA;
        this._url = source.url;
        this._defaultUrl = source.defaultUrl || source.url;
        this._title = source.title || '';
        this._mediaType = source.mediaType;
        this._apiUrl = source.apiUrl;
        this._mainColor = source.mainColor;
        this._className = source.className;
        this._titleImageUrl = source.titleImageUrl;
        this._regressMode = false;
    }

    get title() {
        return this._title;
    }

    get url() {
        return this._url;
    }

    get defaultUrl() {
        return this._defaultUrl;
    }

    get mediaType() {
        return this._mediaType;
    }

    get apiUrl() {
        return this._apiUrl;
    }

    get mainColor() {
        return this._mainColor;
    }

    get className() {
        return this._className;
    }

    get titleImageUrl() {
        return this._titleImageUrl;
    }

    get displayType() {
        return this._regressMode ? TileType.SITE : this._type;
    }

    setUrl(url) {
        this._url = url;
    }

    regressToOrdinaryTile() {
        this._regressMode = true;
    }

    compare(tileInfo) {
        return this.type === tileInfo.type && this.mediaType === tileInfo.tile.mediaType;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            mediaType: this.mediaType,
            defaultUrl: this.defaultUrl,
            apiUrl: this.apiUrl,
            mainColor: this.mainColor,
            className: this.className,
            titleImageUrl: this.titleImageUrl
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = MediaTile;

},{"../../common/utils/url-utils":119,"./decorated-site-tile":85,"./tile-type":98}],
"91":[function(require,module,exports){
"use strict";

const TileType = require('./tile-type');
const BaseTile = require('./base-tile');

class MusicTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.MUSIC;
        this._isApp = source.isApp === true;
        this._title = source.title || '';
    }

    get title() {
        return this._title;
    }

    get isApp() {
        return this._isApp;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            isApp: this.isApp
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = MusicTile;
},{"./base-tile":82,"./tile-type":98}],
"92":[function(require,module,exports){
"use strict";

function PresetsState(source) {
    source = source || { };
    this.__currentPresetsStr = source.currentPresetsStr || '';
    this.__lastDiff = source.lastDiff || '';
    this.__featureApplied = source.featureApplied || { };
}

PresetsState.prototype = {
    get lastDiff() {
        return this.__lastDiff;
    },
    findDiff: function(newPresetsStr) {
        var prevPresetsStr = this.__currentPresetsStr;

        var result =
            newPresetsStr.startsWith(prevPresetsStr) && prevPresetsStr.length > 0 ?
                newPresetsStr.slice(prevPresetsStr.length + 1) :
                newPresetsStr;

        return result.trim();
    },
    changeState: function(newPresetsStr) {
        this.__lastDiff = this.findDiff(newPresetsStr);
        this.__currentPresetsStr = newPresetsStr;
        this.disapplyAllFeatures();
    },
    applyFeature: function(feature) {
        this.__featureApplied[feature] = true;
    },
    isFeatureApplied: function(feature) {
        return this.__featureApplied[feature];
    },
    isAllFeaturesApplied: function() {
        return Object.keys(this.__featureApplied).every(function(feature) {
            return this.__featureApplied[feature] === true;
        }.bind(this));
    },
    disapplyAllFeatures: function() {
        Object.keys(this.__featureApplied).forEach(function(feature) {
            this.__featureApplied[feature] = false;
        }.bind(this));
    },
    json: function() {
        return {
            currentPresetsStr: this.__currentPresetsStr,
            featureApplied: this.__featureApplied
        };
    }
};

module.exports = PresetsState;

},{}],
"93":[function(require,module,exports){
"use strict";

const objectUtils = require('../../common/utils/object-utils');

const TileType = require('./tile-type');
const SiteTile = require('./site-tile');

class PromoTile extends SiteTile {
    constructor(source) {
        const siteSource = objectUtils.findNestedObjectByPropertyName(source, 'site') || {}; // this lines are for
        const extendedSource = Object.assign({}, source, siteSource);                         // correct comparison
        extendedSource.url = extendedSource.fixedUrl || extendedSource.url;                 // with board tiles

        super(extendedSource);

        this._bannerId = source.bannerId;
        this._type = TileType.PROMO;
        this._action = source.action || {};
        this._icon = source.icon || { url: '' };
        this._category = source.category || '';
        this._background = source.background || { color: '#ffffff' };
        this._src = siteSource;
    }

    get icon() {
        return this._icon;
    }

    get action() {
        return this._action;
    }

    get category() {
        return this._category;
    }

    get background() {
        return this._background;
    }

    get bannerId() {
        return this._bannerId;
    }

    get backText() {
        return this.action.backText || 'Перейти<br>на сайт';
    }

    get src() {
        return this._src;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            icon: this.icon,
            action: this.action,
            category: this.category,
            background: this.background,
            bannerId: this.bannerId,
            src: this.src
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = PromoTile;
},{"../../common/utils/object-utils":115,"./site-tile":95,"./tile-type":98}],
"94":[function(require,module,exports){
"use strict";

const TileType = require('./tile-type');
const BaseTile = require('./base-tile');

class ShowcaseTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.SHOWCASE;
        this._showcaseType = source.showcaseType || 'games';
        this._title = source.title || '';
        this._url = 'games_widget';
        this._custom = true;
    }

    get title() {
        return this._title;
    }

    get showcaseType() {
        return this._showcaseType;
    }

    get url() {
        return this._url;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            showcaseType: this.showcaseType
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = ShowcaseTile;
},{"./base-tile":82,"./tile-type":98}],
"95":[function(require,module,exports){
"use strict";

const urlUtils = require('../../common/utils/url-utils');

const TileType = require('./tile-type');
const BaseTile = require('./base-tile');

class SiteTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.SITE;
        this._url = source.url || undefined;
        this._title = source.title || '';
        this._extendedInfo = source.extendedInfo || undefined;
        this._hostname = urlUtils.getHostname(this._url);
        this._favicon = source.favicon || '';
        this._color = source.color || undefined;
        this._isDomain = urlUtils.isDomain(this._url);
        this._priority = source.priority || 0;
        this._customTitle = source.customTitle || undefined; // название, которое задал пользователь
        this._ignoreExtended = false;
    }

    get title() {
        return this._title;
    }

    get url() {
        return this._url;
    }

    get extendedInfo() {
        return this._extendedInfo;
    }

    get hostname() {
        return this._hostname;
    }

    get favicon() {
        return this._favicon;
    }

    get color() {
        return this._color;
    }

    get isDomain() {
        return this._isDomain;
    }

    get priority() {
        return this._priority;
    }

    get isExtended() {
        return this._extendedInfo !== undefined && !this._ignoreExtended;
    }

    get displayType() {
        return this.isExtended ? this._extendedInfo.type : 'site';
    }

    regressToOrdinaryTile() {
        this._ignoreExtended = true;
    }

    revertToOrdinaryTile() {
        this._extendedInfo = undefined;
    }

    setColor(value) {
        this._color = value;
    }

    setExtendedInfo(info) {
        this._extendedInfo = info;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            customTitle: this._customTitle,
            url: this.url,
            hostname: this.hostname,
            color: this.color,
            favicon: this.favicon,
            isDomain: this.isDomain,
            priority: this.priority,
            extendedInfo: this.extendedInfo
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = SiteTile;
},{"../../common/utils/url-utils":119,"./base-tile":82,"./tile-type":98}],
"96":[function(require,module,exports){
"use strict";

function ThemesData(data) {
    this._themes = data.themes || [ ];
    this._authors = data.authors || [ ];
    this._settings = data.settings || { };
    this._categories = data.categories || { };
    this._onboardingThemes = data.onboardingThemes || [];
}

ThemesData.prototype = {
    get data() {
        return {
            themes: this._themes,
            authors: this._authors,
            settings: this._settings,
            categories: this._categories,
            onboardingThemes: this._onboardingThemes
        };
    },
    addUserThemes: function() {
        this._themes = (this._settings.userThemes || [ ]).concat(this._themes);
        return this;
    },
    setDefaultThemeIfNeeded: function() {
        if (this._settings === undefined || this._settings.activeId === undefined) { //checks if user already saved some themes settings
            var defaultTheme = ThemesData.findDefaultTheme(this._themes || []) || {};

            this._settings = {
                activeId: defaultTheme.id
            };
        }

        return this;
    },
    setRandomThemeIfNeeded: function() {
        if (this._settings.random) {
            this._settings.activeId = ThemesData.getRandomTheme(this._themes).id;
        }

        return this;
    }
};

ThemesData.findDefaultTheme = function(themes) {
    return themes.find(function (theme) {
        return theme.default === true;
    });
};

ThemesData.getRandomTheme = function(themes) {
    var availableThemes = themes.filter(function(theme) {
        return !theme.hidden;
    });

    return availableThemes[Math.floor(Math.random() * availableThemes.length)];
};

ThemesData.findActiveTheme = function(themesData) {
    if (themesData.settings && themesData.settings.activeId !== undefined && themesData.themes) {
        return themesData.themes.find(function (theme) {
            return theme.id === themesData.settings.activeId;
        });
    }
};

module.exports = ThemesData;
},{}],
"97":[function(require,module,exports){
"use strict";

module.exports = {
    MAX_BOARDS_COUNT: 20,
    MAX_TILES_COUNT: 12,
    ABSOLUTELY_MAX_TILES_COUNT: 24
};
},{}],
"98":[function(require,module,exports){
"use strict";

module.exports = {
    SITE: 'site',
    CHAT: 'chat',
    PROMO: 'promo',
    EMAIL: 'email',
    MUSIC: 'music',
    WEATHER: 'weather',
    CURRENCY: 'currency',
    HORO: 'horo',
    TRAFFIC: 'traffic',
    SHOWCASE: 'showcase',
    MEDIA: 'media',
    BLANK: 'blank',
    DEFAULT: 'default'
};
},{}],
"99":[function(require,module,exports){
"use strict";

const BaseTile = require('./base-tile');
const TileType = require('./tile-type');

class WeatherTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.WEATHER;
        this._url = 'http://pogoda.mail.ru';
        this._title = source.title || '';
        this._defaultImage = source.defaultImage || '/img/no-int-big-white.png';
    }

    get title() {
        return this._title;
    }

    get url() {
        return this._url;
    }

    get defaultImage() {
        return this._defaultImage;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title,
            url: this.url,
            defaultImage: this.defaultImage
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = WeatherTile;

},{"./base-tile":82,"./tile-type":98}],
"100":[function(require,module,exports){
var urlUtils = require('../utils/url-utils');

function fetchJson(url, options) {
    return fetch(url, options)
        .then(function(response) {
            if (!response.ok) {
                return Promise.reject(response.status);
            }

            return response.json();
        });
}

function get(url, options) {
    options = options || { };
    return fetchJson(url, options);
}

function getWithParams(url, params, options) {
    var fullUrl = url + '?' + urlUtils.paramsToString(params);
    return fetchJson(fullUrl, options);
}

module.exports = {
    get: get,
    getWithParams: getWithParams
};
},{"../utils/url-utils":119}],
"101":[function(require,module,exports){
"use strict";

var urlUtils = require('../utils/url-utils');
var socialNetworks = require('../constants/social-networks');

var vkRegex = /^(www\.)?(new\.)?(vkontakte\.|vk\.)/;
var mmRegex = /^(www\.)?(my\.mail\.)/;
var okRegex = /^(www\.)?(odnoklassniki\.|ok\.)/;
var twRegex = /^(www\.)?(twitter\.)/;

module.exports = {
    getSocialInfoForUrl: function(url) {
        var hostname = urlUtils.getHostname(url) || '';
        var pathname = urlUtils.getPathname(url) || '';

        if (vkRegex.test(hostname) && pathname.length > 1) {
            var vkScreenName = pathname.substring(1);

            return {
                network: socialNetworks.VK,
                screenName: vkScreenName
            };
        }

        if (mmRegex.test(hostname) && pathname.length > 1) {
            var mmScreenName = pathname;

            return {
                network: socialNetworks.MM,
                screenName: mmScreenName
            };
        }

        if (okRegex.test(hostname) && pathname.length > 1) {

            return {
                network: socialNetworks.OK,
                screenName: url
            };
        }

        if (twRegex.test(hostname) && pathname.length > 1) {
            var twScreenName = pathname.substring(1);

            return {
                network: socialNetworks.TW,
                screenName: twScreenName
            };
        }

        return undefined;
    }
};
},{"../constants/social-networks":75,"../utils/url-utils":119}],
"102":[function(require,module,exports){
"use strict";

const chrome = require('../factory/chrome-factory')();
const specificValues = require('./../constants/specific-values');

// all functions should be async
module.exports = Object.assign({}, specificValues, {

    getRfr() {
        return new Promise(resolve => {
            resolve(null);
        });
    },
    getFr() {
        return new Promise(resolve => {

            resolve(this.FR_VALUE);
        });
    },
    getAll() {
        const result = { };
        void 0;

        Object.keys(this).forEach(key => {
            const value = this[key];

            if (typeof value !== 'function') {
                result[key] = value;
            }
        });


        void 0;

        return Promise.all([
            this.getFr(),
            this.getRfr()
        ]).then(data => {
            void 0;
            result.FR_VALUE = data[0];
            result.RFR_VALUE = data[1];

            return result;
        });
    }
});
},{"../factory/chrome-factory":79,"./../constants/specific-values":77}],
"103":[function(require,module,exports){
"use strict";

const SpecialTile = require('./special-tile');

class IframeTile extends SpecialTile {
    constructor(source) {
        super(source);
        this._url = source.url || '';
    }

    get url() {
        return this._url;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            url: this.url
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = IframeTile;
},{"./special-tile":107}],
"104":[function(require,module,exports){
"use strict";

const SpecialTile = require('./special-tile');

class NewYearTile extends SpecialTile {
    constructor(source) {
        super(source);
    }
}

module.exports = NewYearTile;
},{"./special-tile":107}],
"105":[function(require,module,exports){
"use strict";

var NewYearTile = require('./ny-tile');
var IframeTile = require('./iframe-tile');
var TileType = require('./special-tile-type');

module.exports = {
    create: function(source) {
        switch (source.type) {
            case TileType.NEW_YEAR:
                return new NewYearTile(source);
            case TileType.IFRAME:
                return new IframeTile(source);
            default:
                return undefined;
        }
    }
};
},{"./iframe-tile":103,"./ny-tile":104,"./special-tile-type":106}],
"106":[function(require,module,exports){
"use strict";

module.exports = {
    DEFAULT: 'special',
    NEW_YEAR: 'new-year',
    IFRAME: 'iframe'
};
},{}],
"107":[function(require,module,exports){
"use strict";

const TileType = require('./special-tile-type');
const BaseTile = require('./../models/base-tile');

class SpecialTile extends BaseTile {
    constructor(source) {
        super(source);
        this._type = source.type || TileType.DEFAULT;
        this._title = source.title;
    }

    get displayType() {
        return TileType.DEFAULT;
    }

    get title() {
        return this.__title;
    }

    json() {
        const baseJson = super.json();
        const specificJson = {
            title: this.title
        };

        return Object.assign({}, baseJson, specificJson);
    }
}

module.exports = SpecialTile;
},{"./../models/base-tile":82,"./special-tile-type":106}],
"108":[function(require,module,exports){
"use strict";

var urlUtils = require('../../common/utils/url-utils');

function createSortBy(key) {
    return;
}

function ArrayBuilder() {
    this.__source = [ ];
    this.__conditionStarted = false;
    this.__conditionValue = false;
}

ArrayBuilder.prototype = {
    get length() {
        return this.__source.length;
    },
    decorateWithCondition: function(callback) {
        var self = this;

        return function() {
            if ((self.__conditionStarted && self.__conditionValue) || !self.__conditionStarted) {
                callback.apply(self);
            }

            return self;
        };
    },
    clear: function() {
        return this.decorateWithCondition(function() {
            this.__source = [ ];
        }).apply(this);
    },
    setSource: function(items) {
        return this.decorateWithCondition(function() {
            this.__source = items.slice(0);
        }).apply(this);
    },
    append: function(list) {
        return this.decorateWithCondition(function() {
            this.__source = this.__source.concat(list);
        }).apply(this);
    },
    prepend: function(list) {
        return this.decorateWithCondition(function() {
            this.__source = list.concat(this.__source);
        }).apply(this);
    },
    sortBy: function(key) {
        return this.decorateWithCondition(function() {
            this.__source = this.__source.sort(function(a, b) {
                if (a[key] < b[key]) {
                    if (a.hasOwnProperty('position') && a.position > -1) {
                        return -1;
                    }

                    return 1;
                }

                if (a[key] > b[key]) {
                    return -1;
                }

                return 0;
            });
        }).apply(this);
    },
    selectFirst: function(count) {
        return this.decorateWithCondition(function() {
            this.__source = this.__source.splice(0, count);
        }).apply(this);
    },
    filter: function(callback) {
        return this.decorateWithCondition(function() {
            this.__source = this.__source.filter(callback);
        }).apply(this);
    },
    if: function(condition) {
        if (this.__conditionStarted) {
            throw new Error('Another if() routine is already in progress');
        }

        this.__conditionStarted = true;
        this.__conditionValue = condition;

        return this;
    },
    endIf: function() {
        if (!this.__conditionStarted) {
            throw new Error('You need to initiate if() routine first');
        }

        this.__conditionStarted = false;

        return this;
    },
    build: function() {
        return this.__source;
    }
};

module.exports = ArrayBuilder;
},{"../../common/utils/url-utils":119}],
"109":[function(require,module,exports){
"use strict";

var asyncForEach = require('./async-foreach');

module.exports = {
    asyncForEach: asyncForEach,

    shuffle: function(arr) {
        for (var j, x, i = arr.length; i; j = Math.floor(Math.random() * i), x = arr[--i], arr[i] = arr[j], arr[j] = x);
        return arr;
    },
    getPrevIndex: function(arrLength, currentIndex) {
        if (arrLength === 1) {
            return currentIndex;
        }
        if (currentIndex !== 0) {
            return currentIndex-1;
        } else {
            return arrLength - 1;
        }
    },
    getNextIndex: function(arrLength, currentIndex) {
        if (arrLength === 1) {
            return 0;
        }

        if (currentIndex > -1 && currentIndex < arrLength - 1) {
            return currentIndex + 1;
        }

        return 0;
    },
    uniq: function(source, identityFn) {
        const seen = new Set();
        return source.filter(item => {
            const key = typeof identityFn === 'function' ? identityFn(item) : item;
            return !seen.has(key) && seen.add(key);
        });
    },
    getRandomItem(arr) {
        return arr[Math.floor(Math.random() * arr.length)];
    },
    getMax(numArr) {
        return Math.max.apply(null, numArr);
    }
};
},{"./async-foreach":110}],
"110":[function(require,module,exports){
"use strict";

module.exports = function(source, fn, done) {
    var count = source.length;
    var index = -1;

    var advance = function advance() {
        index++;

        if (index < count) {
            setTimeout(process, 0);
        } else {
            if (done) {
                setTimeout(done, 0);
            }
        }
    };

    var process = function process() {
        var item = source[index];

        if (!fn) {
            advance();
        } else {
            fn(item, index, function next() {
                advance();
            });
        }
    };

    advance();
};
},{}],
"111":[function(require,module,exports){
"use strict";

var BLOCKSIZE = 5;
var PALETTESIZE = 10;

function makeRGB(name){
    return ['rgba(', name, ')'].join('');
}

function convertAlpha(value) {
    return value / 255;
}

function mapPalette(palette){
    return palette.map(function(c){ return makeRGB(c.name); });
}

function RGBA(r, g, b, a) {
    this.r = r;
    this.g = g;
    this.b = b;
    this.a = a;
}

RGBA.prototype = {
    toString: function() {
        return [ this.r, this.g, this.b, this.a ].join(',');
    },
    toRgbaString: function() {
        return 'rgba(' + this.toString() + ')';
    },
    toPlainObject: function() {
        return {
            r: this.r,
            g: this.g,
            b: this.b,
            a: this.a
        };
    }
};

module.exports = function(data, opts) {
    opts = opts || {};
    var exclude = opts.exclude || [ ],// for example, to exlude white and black:  [ '0,0,0', '255,255,255' ],
        ignoreTransparentPixels = opts.ignoreTransparentPixels === true,
        paletteSize = opts.paletteSize || PALETTESIZE;

    return new Promise(function(resolve) {
        var length        = /*( img.width * img.height ) ||*/ data.length,
            colorCounts   = {},
            rgbaString     = '',
            rgba          = {},
            colors        = {
                dominant: { name: '', count: 0 },
                palette:  Array.apply(null, new Array(paletteSize)).map(Boolean).map(function(a){ return { name: '0,0,0,0', count: 0 }; })
            };

        // Loop over all pixels, in BLOCKSIZE iterations.
        var i = 0;
        var createSomeCallback = function(color, count) {
            return function(c) {
                if (count > c.count ) {
                    c.color = color;
                    c.count = count;

                    return true;
                }

                return false;
            };
        };

        var excluded;

        while (i < length) {
            rgba = new RGBA(data[i], data[i + 1], data[i + 2], convertAlpha(data[i + 3]));
            rgbaString = rgba.toString();

            // Keep track of counts.
            if (rgbaString in colorCounts) {
                colorCounts[rgbaString] = colorCounts[rgbaString] + 1;
            } else {
                colorCounts[rgbaString] = 1;
            }

            // Find dominant and palette, ignoring those colors in the exclude list.
            excluded = (exclude.indexOf(makeRGB(rgbaString)) > -1) || (ignoreTransparentPixels && rgba.a < 0.05);

            if (!excluded) {
                var colorCount = colorCounts[rgbaString];

                if (colorCount > colors.dominant.count){
                    colors.dominant.color = rgba;
                    colors.dominant.count = colorCount;
                } else {
                    colors.palette.some(createSomeCallback(rgba, colorCount));
                }
            }

            // Increment!
            i += BLOCKSIZE * 4;
        }

        resolve(colors.dominant.color.toPlainObject());
    });
};
},{}],
"112":[function(require,module,exports){
"use strict";

function extend(Parent, Child) {
    var F = function() { };
    F.prototype = Parent.prototype;
    Child.prototype = new F();
    Child.prototype.constructor = Child;
    Child.superclass = Parent.prototype;
}

module.exports = extend;
},{}],
"113":[function(require,module,exports){
"use strict";

module.exports = function() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random()*16|0, v = c == 'x' ? r : (r&0x3|0x8);
        return v.toString(16);
    });
};
},{}],
"114":[function(require,module,exports){
"use strict";

const dominantColor = require('./dominant-color');

function load(src) {
    return new Promise(function(resolve, reject) {
        const img = new Image();

        if (!src.startsWith('data:')) {
            img.crossOrigin = 'Anonymous';
        }

        img.onload = () => {
            resolve(img);
        };

        img.onerror = err => {
            reject(err);
        };

        img.src = src;
    });
}

function getContext(img) {
    const context = document.createElement('canvas').getContext('2d');
    context.drawImage(img, 0, 0);

    return context;
}

function getImageData(img) {
    return getContext(img).getImageData(0, 0, img.width, img.height);
}

function extractDominantColor(src) {
    return load(src).then(img => {
        return dominantColor(getImageData(img).data, { ignoreTransparentPixels: true });
    });
}

function extractTopLeftPixelColor(src) {
    return load(src).then(img => {
        const data = getImageData(img).data;

        return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
    });
}

function getImageDimensions(src) {
    return load(src).then(img => {
        return {
            width: img.width,
            height: img.height
        };
    });
}

function isSquare(src) {
    return getImageDimensions(src).then(dimensions => dimensions.width === dimensions.height);
}

function fit(img, maxWidth, maxHeight, outputOptions) {
    const imgPromise = img instanceof Image ? Promise.resolve(img) : load(img);

    return imgPromise.then(img => {
        const ratio = maxWidth / maxHeight;
        const imgWidth = img.width;
        const imgHeight = img.height;
        const currentRatio = imgWidth / imgHeight;

        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');

        let options = {
            sWidth: null, // image crop width
            sHeight: null, // image crop height
            sX: null, // x coord of crop left corner
            sY: null, // y coord of crop left corner
            dWidth: null, // canvas width
            dHeight: null // canvas height
        };

        // calculate crop and resize values
        if (currentRatio > ratio) {
            if (imgHeight > maxHeight) {
                options.dWidth = maxWidth;
                options.dHeight = maxHeight;
            } else {
                options.dWidth = imgHeight * ratio;
                options.dHeight = imgHeight;
            }

            options.sX = (imgWidth - imgHeight * ratio) / 2;
            options.sY = 0;
            options.sWidth = imgHeight * ratio;
            options.sHeight = imgHeight;

        } else {
            if (imgWidth > maxWidth) {
                options.dWidth = maxWidth;
                options.dHeight = maxHeight;
            } else {
                options.dWidth = imgWidth;
                options.dHeight = imgWidth / ratio;
            }

            options.sX = 0;
            options.sY = (imgHeight - imgWidth / ratio) / 2;
            options.sWidth = imgWidth;
            options.sHeight = imgWidth / ratio;
        }

        // round all values
        Object.keys(options).forEach(key => {
            options[key] = Math.round(options[key]);
        });

        canvas.width = options.dWidth;
        canvas.height = options.dHeight;

        context.drawImage(img, options.sX, options.sY, options.sWidth, options.sHeight,
            0, 0, options.dWidth, options.dHeight);

        outputOptions = outputOptions || { };
        const outputFormat = outputOptions.format;
        const mimeType = outputOptions.type;
        const imageQuality = outputOptions.quality;

        return new Promise(resolve => {
            if (outputFormat === 'blob') {
                canvas.toBlob(resolve, mimeType, imageQuality);
            } else {
                resolve(canvas.toDataURL(mimeType, imageQuality));
            }
        });
    });
}

function convertToDataUrl(src) {
    return load(src).then(img => {
        const canvas = document.createElement('canvas');

        canvas.width = img.width;
        canvas.height = img.height;

        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0);

        return canvas.toDataURL('image/png');
    });
}

function convertToFile(img, outputOptions) {
    return new Promise(resolve => {
        const canvas = document.createElement('canvas');

        canvas.width = img.width;
        canvas.height = img.height;

        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0);

        canvas.toBlob(resolve, outputOptions.type, outputOptions.quality);
    });
}

module.exports = {
    loadImg: load,
    fit,
    convertToDataUrl,
    convertToFile,
    extractDominantColor,
    extractTopLeftPixelColor,
    getImageDimensions,
    isSquare
};
},{"./dominant-color":111}],
"115":[function(require,module,exports){
"use strict";

module.exports = {
    getPropertyByPath: function(obj, propPath) {
        if (obj === undefined) {
            return null;
        }

        var pathArr = propPath.split('.'),
            prop = obj;

        var noProperty = pathArr.some(function(node) {
            prop = prop[node];
            return prop === undefined;
        });

        return noProperty ? null : prop ;
    },
    findNestedObjectByPropertyName: function(obj, propName) {
        var nestedObj;

        if (!this.isObject(obj)){
            return;
        }

        if (obj.hasOwnProperty(propName)) {
            var target = obj[propName];
            return this.isObject(target) ? target : undefined;
        }

        Object.keys(obj).some(function(key) {
            nestedObj = this.findNestedObjectByPropertyName(obj[key], propName);
            return nestedObj !== undefined;
        }.bind(this));

        return nestedObj;
    },
    isObject: function(obj) {
        return obj === Object(obj) && !Array.isArray(obj);
    },
    isEmpty: function(obj) {
        return Object.getOwnPropertyNames(obj).length === 0;
    }
};

},{}],
"116":[function(require,module,exports){
"use strict";

module.exports = {
    array: function() {
        if (!Array.prototype.find) {
            Array.prototype.find = function(predicate) {
                if (!this) {
                    throw new TypeError('Array.prototype.find called on null or undefined');
                }
                if (typeof predicate !== 'function') {
                    throw new TypeError('predicate must be a function');
                }
                var list = Object(this);
                var length = list.length >>> 0;
                var thisArg = arguments[1];
                var value;

                for (var i = 0; i < length; i++) {
                    value = list[i];
                    if (predicate.call(thisArg, value, i, list)) {
                        return value;
                    }
                }
                return undefined;
            };
        }

        if (!Array.prototype.findIndex) {
            Array.prototype.findIndex = function(predicate) {
                if (!this) {
                    throw new TypeError('Array.prototype.find called on null or undefined');
                }
                if (typeof predicate !== 'function') {
                    throw new TypeError('predicate must be a function');
                }
                var list = Object(this);
                var length = list.length >>> 0;
                var thisArg = arguments[1];
                var value;

                for (var i = 0; i < length; i++) {
                    value = list[i];
                    if (predicate.call(thisArg, value, i, list)) {
                        return i;
                    }
                }
                return -1;
            };
        }

        if (!Array.prototype.includes) {
            Array.prototype.includes = function(searchElement/*, fromIndex*/) {
                var O = Object(this);
                var len = parseInt(O.length) || 0;
                if (len === 0) {
                    return false;
                }
                var n = parseInt(arguments[1]) || 0;
                var k;
                if (n >= 0) {
                    k = n;
                } else {
                    k = len + n;
                    if (k < 0) {
                        k = 0;
                    }
                }
                while (k < len) {
                    var currentElement = O[k];
                    if (searchElement === currentElement ||
                        (searchElement !== searchElement && currentElement !== currentElement)
                    ) {
                        return true;
                    }
                    k++;
                }
                return false;
            };
        }

        return this;
    },

    string: function() {
        if (!String.prototype.includes) {
            String.prototype.includes = function() {
                return String.prototype.indexOf.apply(this, arguments) !== -1;
            };
        }

        return this;
    },

    object: function() {
        if (!Object.assign) {
            Object.defineProperty(Object, 'assign', {
                enumerable: false,
                configurable: true,
                writable: true,
                value: function(target, firstSource) {
                    if (target === undefined || target === null) {
                        throw new TypeError('Cannot convert first argument to object');
                    }

                    var to = Object(target);
                    for (var i = 1; i < arguments.length; i++) {
                        var nextSource = arguments[i];
                        if (nextSource === undefined || nextSource === null) {
                            continue;
                        }

                        var keysArray = Object.keys(Object(nextSource));
                        for (var nextIndex = 0, len = keysArray.length; nextIndex < len; nextIndex++) {
                            var nextKey = keysArray[nextIndex];
                            var desc = Object.getOwnPropertyDescriptor(nextSource, nextKey);
                            if (desc !== undefined && desc.enumerable) {
                                to[nextKey] = nextSource[nextKey];
                            }
                        }
                    }
                    return to;
                }
            });
        }

        if (!Object.values) {
            Object.defineProperty(Object, 'values', {
                enumerable: false,
                configurable: true,
                writable: true,
                value(target) {
                    if (target === undefined || target === null) {
                        throw new TypeError('Cannot convert first argument to object');
                    }

                    return Object.keys(target).map(key => target[key]);
                }
            });
        }

        if (!Object.entries) {
            Object.defineProperty(Object, 'entries', {
                enumerable: false,
                configurable: true,
                writable: true,
                value(target) {
                    if (target === undefined || target === null) {
                        throw new TypeError('Cannot convert first argument to object');
                    }

                    return Object.keys(target).map(key => [key, target[key]]);
                }
            });
        }

        return this;
    },

    canvas: function() {
        if (typeof HTMLCanvasElement !== 'undefined' && !HTMLCanvasElement.prototype.toBlob) {
            Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
                value: function (callback, type, quality) {

                    var binStr = atob( this.toDataURL(type, quality).split(',')[1] ),
                        len = binStr.length,
                        arr = new Uint8Array(len);

                    for (var i=0; i<len; i++ ) {
                        arr[i] = binStr.charCodeAt(i);
                    }

                    callback( new Blob( [arr], {type: type || 'image/png'} ) );
                }
            });
        }
    }
};
},{}],
"117":[function(require,module,exports){
"use strict";

var extend = require('./extend');
var urlUtils = require('./url-utils');

var ArrayBuilder = require('./array-builder');

function SiteArrayBuilder() { }

extend(ArrayBuilder, SiteArrayBuilder);

SiteArrayBuilder.prototype.extractUniqueDomains = function() {
    return this.decorateWithCondition(function() {
        var cache = {}, results = [];

        this.__source.forEach(function(item) {
            var baseUrl = urlUtils.getBaseUrl(item.url);
            var hostname = urlUtils.getHostname(item.url);

            if (!baseUrl || !hostname) {
                return;
            }

            if (!cache.hasOwnProperty(hostname)) {
                cache[hostname] = true;
                item.url = baseUrl;
                results.push(item);
            }
        });

        this.__source = results;
    }).apply(this);
};

SiteArrayBuilder.prototype.addSites = function(sites) {
    var source = this.__source;

    return this.decorateWithCondition(function() {
        sites.forEach(function (item) {
            if (item.hasOwnProperty('position') && item.position > -1) {
                return source.splice(item.position, 0, item);
            }

            source.push(item);
        });
    }).apply(this);
};

SiteArrayBuilder.prototype.addCustomSitesFrom = function(sites) {
    var source = this.__source;

    return this.decorateWithCondition(function() {
        sites.filter(function (items) {
            return (items.hasOwnProperty('custom') && items.custom === true) || (items.hasOwnProperty("pinned") && items.pinned === true);
        }).forEach(function (site) {
            if (site.hasOwnProperty('position') && site.position > -1) {
                source.splice(site.position, 0, site);
            } else {
                source.push(site);
            }
        });
    }).apply(this);
};

SiteArrayBuilder.prototype.filterHostnames = function(list) {
    return this.filter(function(site) {
        var index = list.findIndex(function(hostname) {
            return hostname === urlUtils.getHostname(site.url);
        });

        return index === -1;
    });
};

SiteArrayBuilder.prototype.filterSiteList = function(list) {
    return this.filter(function(site) {
        var siteHostname = urlUtils.getHostname(site.url);
        var siteIsDomain = urlUtils.isDomain(site.url);

        var index = list.findIndex(function(item) {
            var itemHostname = urlUtils.getHostname(item.url);
            var itemIsDomain = urlUtils.isDomain(item.url);

            return (itemIsDomain && siteIsDomain) && (itemHostname === siteHostname);
        });

        return index === -1;
    });
};

module.exports = SiteArrayBuilder;
},{"./array-builder":108,"./extend":112,"./url-utils":119}],
"118":[function(require,module,exports){
"use strict";

module.exports = {
    score: function (str1, str2, fuzziness) {
        if (str1 === str2) {
            return 1;
        }

        if (str2 === '') {
            return 0;
        }

        var runningScore = 0,
            charScore,
            finalScore,
            string = str1,
            lString = string.toLowerCase(),
            strLength = string.length,
            lWord = str2.toLowerCase(),
            wordLength = str2.length,
            idxOf,
            i,
            startAt = 0,
            fuzzies = 1,
            fuzzyFactor;

        if (fuzziness) {
            fuzzyFactor = 1 - fuzziness;
        }

        // Walk through word and add up scores.
        // Code duplication occurs to prevent checking fuzziness inside for loop
        if (fuzziness) {
            for (i = 0; i < wordLength; ++i) {

                // Find next first case-insensitive match of a character.
                idxOf = lString.indexOf(lWord[i], startAt);

                if (-1 === idxOf) {
                    fuzzies += fuzzyFactor;
                    continue;
                } else if (startAt === idxOf) {
                    // Consecutive letter & start-of-string Bonus
                    charScore = 0.7;
                } else {
                    charScore = 0.1;

                    // Acronym Bonus
                    // Weighing Logic: Typing the first character of an acronym is as if you
                    // preceded it with two perfect character matches.
                    if (string[idxOf - 1] === ' ') charScore += 0.8;
                }

                // Same case bonus.
                if (string[idxOf] === str2[i]) charScore += 0.1;

                // Update scores and startAt position for next round of indexOf
                runningScore += charScore;
                startAt = idxOf + 1;
            }
        } else {
            for (i = 0; i < wordLength; ++i) {
                idxOf = lString.indexOf(lWord[i], startAt);
                if (-1 === idxOf) {
                    return 0;
                } else if (startAt === idxOf) {
                    charScore = 0.7;
                } else {
                    charScore = 0.1;
                    if (string[idxOf - 1] === ' ') charScore += 0.8;
                }
                if (string[idxOf] === str2[i]) charScore += 0.1;
                runningScore += charScore;
                startAt = idxOf + 1;
            }
        }

        finalScore = 0.5 * (runningScore / strLength + runningScore / wordLength) / fuzzies;

        if ((lWord[0] === lString[0]) && (finalScore < 0.85)) {
            finalScore += 0.15;
        }

        return finalScore;
    }
};
},{}],
"119":[function(require,module,exports){
"use strict";

var punycode = require('punycode');
var normalizeUrl = require('normalize-url');

var DEFAULT_PROTOCOL = 'http:';

function decode(url) {
    return punycode.toUnicode(url);
}

function createCorrectUrlObject(input, hostname) {
    var correctUrl;

    if (hostname === undefined) {
        hostname = '';
    }

    if (/^(https?|ftp|chrome(-extension)?):\/\/\S+/i.test(input)) { // correct url
        correctUrl = input;
    } else if (/^\/[^\/]\S+/i.test(input)) { // relative url with leading '/'
        correctUrl = DEFAULT_PROTOCOL.concat('//').concat(hostname).concat(input);
    } else if (/^\/\/\S+/i.test(input)) { // no protocol but '//'
        correctUrl = DEFAULT_PROTOCOL.concat(input);
    } else if (/^(\S+\.\S{2,11}(\/\S+)?)/i.test(input)) { // no protocol and no '//'
        correctUrl = DEFAULT_PROTOCOL.concat('//').concat(input);
    } else { // relative url without leading '/'
        correctUrl = DEFAULT_PROTOCOL.concat('//').concat(hostname).concat('/').concat(input);
    }

    return new URL(correctUrl);
}

function decodeHostname(input, hostname) {
    return input.replace(hostname, decode(hostname));
}

function stripHttpHttps(url) {
    return url.replace(/^https?:/, '');
}

function paramsToString(params, separator, alphabetically) {
    separator = separator !== undefined ? separator : '&';

    var paramsKeys = Object.keys(params);

    if (alphabetically) {
        paramsKeys.sort();
    }

    return paramsKeys.reduce(function(prevResult, key) {
        return prevResult  + key + '=' + params[key] + separator;
    }, '').slice(0, -separator.length || undefined);
}

module.exports = {
    isValidUrl: function(input) {
        try {
            createCorrectUrlObject(input, '');
            return true;
        } catch(err) {
            return false;
        }

    },
    isDomain: function(input) {
        try {
            var url = createCorrectUrlObject(input, '');
            return url.pathname === '/';
        } catch(err) {
            return false;
        }
    },
    getBaseUrl: function(input) {
        try {
            var urlObject = createCorrectUrlObject(input, '');
            return decodeHostname(urlObject.origin, urlObject.hostname);
        } catch(err) {
            return null;
        }
    },
    getCleanUrl: function(input) {
        try {
            var urlObject = createCorrectUrlObject(input);
            return decodeHostname(urlObject.origin + urlObject.pathname, urlObject.hostname);
        } catch(err) {
            return null;
        }
    },
    getHostname: function(input) {
        try {
            var urlObject = createCorrectUrlObject(input, '');
            return decode(urlObject.hostname.replace(/^www[0-9]*\./i, ''));
        } catch(err) {
            return null;
        }
    },
    getPathname: function(input) {
        try {
            var urlObject = createCorrectUrlObject(input, '');
            if (urlObject.pathname === '/') return urlObject.pathname;
            return decode(urlObject.pathname.replace(/\/$/i, ''));
        } catch(err) {
            return null;
        }
    },
    createCorrectUrl: function(input, hostname/*, protocol*/) {
        var urlObject = createCorrectUrlObject(input, hostname);
        return decodeHostname(urlObject.href, urlObject.hostname);
    },
    normalize: function(url) {
        return normalizeUrl(url);
    },
    compare: function(url1, url2) {
        if (url1 === url2) {
            return true;
        }

        var result = false;

        try {
            result = normalizeUrl(stripHttpHttps(url1)) === normalizeUrl(stripHttpHttps(url2));
        } catch (err) { /* Ignore malformed URLs */}

        return result;
    },
    stripHttpHttps: stripHttpHttps,
    paramsToString: paramsToString
};
},{"normalize-url":135,"punycode":142}],
"120":[function(require,module,exports){
// Copyright Joyent, Inc. and other Node contributors.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the
// following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
// OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
// USE OR OTHER DEALINGS IN THE SOFTWARE.

function EventEmitter() {
  this._events = this._events || {};
  this._maxListeners = this._maxListeners || undefined;
}
module.exports = EventEmitter;

// Backwards-compat with node 0.10.x
EventEmitter.EventEmitter = EventEmitter;

EventEmitter.prototype._events = undefined;
EventEmitter.prototype._maxListeners = undefined;

// By default EventEmitters will print a warning if more than 10 listeners are
// added to it. This is a useful default which helps finding memory leaks.
EventEmitter.defaultMaxListeners = 10;

// Obviously not all Emitters should be limited to 10. This function allows
// that to be increased. Set to zero for unlimited.
EventEmitter.prototype.setMaxListeners = function(n) {
  if (!isNumber(n) || n < 0 || isNaN(n))
    throw TypeError('n must be a positive number');
  this._maxListeners = n;
  return this;
};

EventEmitter.prototype.emit = function(type) {
  var er, handler, len, args, i, listeners;

  if (!this._events)
    this._events = {};

  // If there is no 'error' event listener then throw.
  if (type === 'error') {
    if (!this._events.error ||
        (isObject(this._events.error) && !this._events.error.length)) {
      er = arguments[1];
      if (er instanceof Error) {
        throw er; // Unhandled 'error' event
      }
      throw TypeError('Uncaught, unspecified "error" event.');
    }
  }

  handler = this._events[type];

  if (isUndefined(handler))
    return false;

  if (isFunction(handler)) {
    switch (arguments.length) {
      // fast cases
      case 1:
        handler.call(this);
        break;
      case 2:
        handler.call(this, arguments[1]);
        break;
      case 3:
        handler.call(this, arguments[1], arguments[2]);
        break;
      // slower
      default:
        len = arguments.length;
        args = new Array(len - 1);
        for (i = 1; i < len; i++)
          args[i - 1] = arguments[i];
        handler.apply(this, args);
    }
  } else if (isObject(handler)) {
    len = arguments.length;
    args = new Array(len - 1);
    for (i = 1; i < len; i++)
      args[i - 1] = arguments[i];

    listeners = handler.slice();
    len = listeners.length;
    for (i = 0; i < len; i++)
      listeners[i].apply(this, args);
  }

  return true;
};

EventEmitter.prototype.addListener = function(type, listener) {
  var m;

  if (!isFunction(listener))
    throw TypeError('listener must be a function');

  if (!this._events)
    this._events = {};

  // To avoid recursion in the case that type === "newListener"! Before
  // adding it to the listeners, first emit "newListener".
  if (this._events.newListener)
    this.emit('newListener', type,
              isFunction(listener.listener) ?
              listener.listener : listener);

  if (!this._events[type])
    // Optimize the case of one listener. Don't need the extra array object.
    this._events[type] = listener;
  else if (isObject(this._events[type]))
    // If we've already got an array, just append.
    this._events[type].push(listener);
  else
    // Adding the second element, need to change to array.
    this._events[type] = [this._events[type], listener];

  // Check for listener leak
  if (isObject(this._events[type]) && !this._events[type].warned) {
    var m;
    if (!isUndefined(this._maxListeners)) {
      m = this._maxListeners;
    } else {
      m = EventEmitter.defaultMaxListeners;
    }

    if (m && m > 0 && this._events[type].length > m) {
      this._events[type].warned = true;
      void 0;
      if (typeof console.trace === 'function') {
        // not supported in IE 10
        void 0;
      }
    }
  }

  return this;
};

EventEmitter.prototype.on = EventEmitter.prototype.addListener;

EventEmitter.prototype.once = function(type, listener) {
  if (!isFunction(listener))
    throw TypeError('listener must be a function');

  var fired = false;

  function g() {
    this.removeListener(type, g);

    if (!fired) {
      fired = true;
      listener.apply(this, arguments);
    }
  }

  g.listener = listener;
  this.on(type, g);

  return this;
};

// emits a 'removeListener' event iff the listener was removed
EventEmitter.prototype.removeListener = function(type, listener) {
  var list, position, length, i;

  if (!isFunction(listener))
    throw TypeError('listener must be a function');

  if (!this._events || !this._events[type])
    return this;

  list = this._events[type];
  length = list.length;
  position = -1;

  if (list === listener ||
      (isFunction(list.listener) && list.listener === listener)) {
    delete this._events[type];
    if (this._events.removeListener)
      this.emit('removeListener', type, listener);

  } else if (isObject(list)) {
    for (i = length; i-- > 0;) {
      if (list[i] === listener ||
          (list[i].listener && list[i].listener === listener)) {
        position = i;
        break;
      }
    }

    if (position < 0)
      return this;

    if (list.length === 1) {
      list.length = 0;
      delete this._events[type];
    } else {
      list.splice(position, 1);
    }

    if (this._events.removeListener)
      this.emit('removeListener', type, listener);
  }

  return this;
};

EventEmitter.prototype.removeAllListeners = function(type) {
  var key, listeners;

  if (!this._events)
    return this;

  // not listening for removeListener, no need to emit
  if (!this._events.removeListener) {
    if (arguments.length === 0)
      this._events = {};
    else if (this._events[type])
      delete this._events[type];
    return this;
  }

  // emit removeListener for all listeners on all events
  if (arguments.length === 0) {
    for (key in this._events) {
      if (key === 'removeListener') continue;
      this.removeAllListeners(key);
    }
    this.removeAllListeners('removeListener');
    this._events = {};
    return this;
  }

  listeners = this._events[type];

  if (isFunction(listeners)) {
    this.removeListener(type, listeners);
  } else {
    // LIFO order
    while (listeners.length)
      this.removeListener(type, listeners[listeners.length - 1]);
  }
  delete this._events[type];

  return this;
};

EventEmitter.prototype.listeners = function(type) {
  var ret;
  if (!this._events || !this._events[type])
    ret = [];
  else if (isFunction(this._events[type]))
    ret = [this._events[type]];
  else
    ret = this._events[type].slice();
  return ret;
};

EventEmitter.listenerCount = function(emitter, type) {
  var ret;
  if (!emitter._events || !emitter._events[type])
    ret = 0;
  else if (isFunction(emitter._events[type]))
    ret = 1;
  else
    ret = emitter._events[type].length;
  return ret;
};

function isFunction(arg) {
  return typeof arg === 'function';
}

function isNumber(arg) {
  return typeof arg === 'number';
}

function isObject(arg) {
  return typeof arg === 'object' && arg !== null;
}

function isUndefined(arg) {
  return arg === void 0;
}

},{}],
"121":[function(require,module,exports){
if (typeof Object.create === 'function') {
  // implementation from standard node.js 'util' module
  module.exports = function inherits(ctor, superCtor) {
    ctor.super_ = superCtor
    ctor.prototype = Object.create(superCtor.prototype, {
      constructor: {
        value: ctor,
        enumerable: false,
        writable: true,
        configurable: true
      }
    });
  };
} else {
  // old school shim for old browsers
  module.exports = function inherits(ctor, superCtor) {
    ctor.super_ = superCtor
    var TempCtor = function () {}
    TempCtor.prototype = superCtor.prototype
    ctor.prototype = new TempCtor()
    ctor.prototype.constructor = ctor
  }
}

},{}],
"122":[function(require,module,exports){
// shim for using process in browser
var process = module.exports = {};

// cached from whatever global is present so that test runners that stub it
// don't break things.  But we need to wrap it in a try catch in case it is
// wrapped in strict mode code which doesn't define any globals.  It's inside a
// function because try/catches deoptimize in certain engines.

var cachedSetTimeout;
var cachedClearTimeout;

(function () {
    try {
        cachedSetTimeout = setTimeout;
    } catch (e) {
        cachedSetTimeout = function () {
            throw new Error('setTimeout is not defined');
        }
    }
    try {
        cachedClearTimeout = clearTimeout;
    } catch (e) {
        cachedClearTimeout = function () {
            throw new Error('clearTimeout is not defined');
        }
    }
} ())
function runTimeout(fun) {
    if (cachedSetTimeout === setTimeout) {
        //normal enviroments in sane situations
        return setTimeout(fun, 0);
    }
    try {
        // when when somebody has screwed with setTimeout but no I.E. maddness
        return cachedSetTimeout(fun, 0);
    } catch(e){
        try {
            // When we are in I.E. but the script has been evaled so I.E. doesn't trust the global object when called normally
            return cachedSetTimeout.call(null, fun, 0);
        } catch(e){
            // same as above but when it's a version of I.E. that must have the global object for 'this', hopfully our context correct otherwise it will throw a global error
            return cachedSetTimeout.call(this, fun, 0);
        }
    }


}
function runClearTimeout(marker) {
    if (cachedClearTimeout === clearTimeout) {
        //normal enviroments in sane situations
        return clearTimeout(marker);
    }
    try {
        // when when somebody has screwed with setTimeout but no I.E. maddness
        return cachedClearTimeout(marker);
    } catch (e){
        try {
            // When we are in I.E. but the script has been evaled so I.E. doesn't  trust the global object when called normally
            return cachedClearTimeout.call(null, marker);
        } catch (e){
            // same as above but when it's a version of I.E. that must have the global object for 'this', hopfully our context correct otherwise it will throw a global error.
            // Some versions of I.E. have different rules for clearTimeout vs setTimeout
            return cachedClearTimeout.call(this, marker);
        }
    }



}
var queue = [];
var draining = false;
var currentQueue;
var queueIndex = -1;

function cleanUpNextTick() {
    if (!draining || !currentQueue) {
        return;
    }
    draining = false;
    if (currentQueue.length) {
        queue = currentQueue.concat(queue);
    } else {
        queueIndex = -1;
    }
    if (queue.length) {
        drainQueue();
    }
}

function drainQueue() {
    if (draining) {
        return;
    }
    var timeout = runTimeout(cleanUpNextTick);
    draining = true;

    var len = queue.length;
    while(len) {
        currentQueue = queue;
        queue = [];
        while (++queueIndex < len) {
            if (currentQueue) {
                currentQueue[queueIndex].run();
            }
        }
        queueIndex = -1;
        len = queue.length;
    }
    currentQueue = null;
    draining = false;
    runClearTimeout(timeout);
}

process.nextTick = function (fun) {
    var args = new Array(arguments.length - 1);
    if (arguments.length > 1) {
        for (var i = 1; i < arguments.length; i++) {
            args[i - 1] = arguments[i];
        }
    }
    queue.push(new Item(fun, args));
    if (queue.length === 1 && !draining) {
        runTimeout(drainQueue);
    }
};

// v8 likes predictible objects
function Item(fun, array) {
    this.fun = fun;
    this.array = array;
}
Item.prototype.run = function () {
    this.fun.apply(null, this.array);
};
process.title = 'browser';
process.browser = true;
process.env = {};
process.argv = [];
process.version = ''; // empty string to avoid regexp issues
process.versions = {};

function noop() {}

process.on = noop;
process.addListener = noop;
process.once = noop;
process.off = noop;
process.removeListener = noop;
process.removeAllListeners = noop;
process.emit = noop;

process.binding = function (name) {
    throw new Error('process.binding is not supported');
};

process.cwd = function () { return '/' };
process.chdir = function (dir) {
    throw new Error('process.chdir is not supported');
};
process.umask = function() { return 0; };

},{}],
"123":[function(require,module,exports){
// Copyright Joyent, Inc. and other Node contributors.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the
// following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
// OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
// USE OR OTHER DEALINGS IN THE SOFTWARE.

'use strict';

// If obj.hasOwnProperty has been overridden, then calling
// obj.hasOwnProperty(prop) will break.
// See: https://github.com/joyent/node/issues/1707
function hasOwnProperty(obj, prop) {
  return Object.prototype.hasOwnProperty.call(obj, prop);
}

module.exports = function(qs, sep, eq, options) {
  sep = sep || '&';
  eq = eq || '=';
  var obj = {};

  if (typeof qs !== 'string' || qs.length === 0) {
    return obj;
  }

  var regexp = /\+/g;
  qs = qs.split(sep);

  var maxKeys = 1000;
  if (options && typeof options.maxKeys === 'number') {
    maxKeys = options.maxKeys;
  }

  var len = qs.length;
  // maxKeys <= 0 means that we should not limit keys count
  if (maxKeys > 0 && len > maxKeys) {
    len = maxKeys;
  }

  for (var i = 0; i < len; ++i) {
    var x = qs[i].replace(regexp, '%20'),
        idx = x.indexOf(eq),
        kstr, vstr, k, v;

    if (idx >= 0) {
      kstr = x.substr(0, idx);
      vstr = x.substr(idx + 1);
    } else {
      kstr = x;
      vstr = '';
    }

    k = decodeURIComponent(kstr);
    v = decodeURIComponent(vstr);

    if (!hasOwnProperty(obj, k)) {
      obj[k] = v;
    } else if (isArray(obj[k])) {
      obj[k].push(v);
    } else {
      obj[k] = [obj[k], v];
    }
  }

  return obj;
};

var isArray = Array.isArray || function (xs) {
  return Object.prototype.toString.call(xs) === '[object Array]';
};

},{}],
"124":[function(require,module,exports){
// Copyright Joyent, Inc. and other Node contributors.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the
// following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
// OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
// USE OR OTHER DEALINGS IN THE SOFTWARE.

'use strict';

var stringifyPrimitive = function(v) {
  switch (typeof v) {
    case 'string':
      return v;

    case 'boolean':
      return v ? 'true' : 'false';

    case 'number':
      return isFinite(v) ? v : '';

    default:
      return '';
  }
};

module.exports = function(obj, sep, eq, name) {
  sep = sep || '&';
  eq = eq || '=';
  if (obj === null) {
    obj = undefined;
  }

  if (typeof obj === 'object') {
    return map(objectKeys(obj), function(k) {
      var ks = encodeURIComponent(stringifyPrimitive(k)) + eq;
      if (isArray(obj[k])) {
        return map(obj[k], function(v) {
          return ks + encodeURIComponent(stringifyPrimitive(v));
        }).join(sep);
      } else {
        return ks + encodeURIComponent(stringifyPrimitive(obj[k]));
      }
    }).join(sep);

  }

  if (!name) return '';
  return encodeURIComponent(stringifyPrimitive(name)) + eq +
         encodeURIComponent(stringifyPrimitive(obj));
};

var isArray = Array.isArray || function (xs) {
  return Object.prototype.toString.call(xs) === '[object Array]';
};

function map (xs, f) {
  if (xs.map) return xs.map(f);
  var res = [];
  for (var i = 0; i < xs.length; i++) {
    res.push(f(xs[i], i));
  }
  return res;
}

var objectKeys = Object.keys || function (obj) {
  var res = [];
  for (var key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) res.push(key);
  }
  return res;
};

},{}],
"125":[function(require,module,exports){
'use strict';

exports.decode = exports.parse = require('./decode');
exports.encode = exports.stringify = require('./encode');

},{"./decode":123,"./encode":124}],
"126":[function(require,module,exports){
// Copyright Joyent, Inc. and other Node contributors.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the
// following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
// OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
// USE OR OTHER DEALINGS IN THE SOFTWARE.

var punycode = require('punycode');

exports.parse = urlParse;
exports.resolve = urlResolve;
exports.resolveObject = urlResolveObject;
exports.format = urlFormat;

exports.Url = Url;

function Url() {
  this.protocol = null;
  this.slashes = null;
  this.auth = null;
  this.host = null;
  this.port = null;
  this.hostname = null;
  this.hash = null;
  this.search = null;
  this.query = null;
  this.pathname = null;
  this.path = null;
  this.href = null;
}

// Reference: RFC 3986, RFC 1808, RFC 2396

// define these here so at least they only have to be
// compiled once on the first module load.
var protocolPattern = /^([a-z0-9.+-]+:)/i,
    portPattern = /:[0-9]*$/,

    // RFC 2396: characters reserved for delimiting URLs.
    // We actually just auto-escape these.
    delims = ['<', '>', '"', '`', ' ', '\r', '\n', '\t'],

    // RFC 2396: characters not allowed for various reasons.
    unwise = ['{', '}', '|', '\\', '^', '`'].concat(delims),

    // Allowed by RFCs, but cause of XSS attacks.  Always escape these.
    autoEscape = ['\''].concat(unwise),
    // Characters that are never ever allowed in a hostname.
    // Note that any invalid chars are also handled, but these
    // are the ones that are *expected* to be seen, so we fast-path
    // them.
    nonHostChars = ['%', '/', '?', ';', '#'].concat(autoEscape),
    hostEndingChars = ['/', '?', '#'],
    hostnameMaxLen = 255,
    hostnamePartPattern = /^[a-z0-9A-Z_-]{0,63}$/,
    hostnamePartStart = /^([a-z0-9A-Z_-]{0,63})(.*)$/,
    // protocols that can allow "unsafe" and "unwise" chars.
    unsafeProtocol = {
      'javascript': true,
      'javascript:': true
    },
    // protocols that never have a hostname.
    hostlessProtocol = {
      'javascript': true,
      'javascript:': true
    },
    // protocols that always contain a // bit.
    slashedProtocol = {
      'http': true,
      'https': true,
      'ftp': true,
      'gopher': true,
      'file': true,
      'http:': true,
      'https:': true,
      'ftp:': true,
      'gopher:': true,
      'file:': true
    },
    querystring = require('querystring');

function urlParse(url, parseQueryString, slashesDenoteHost) {
  if (url && isObject(url) && url instanceof Url) return url;

  var u = new Url;
  u.parse(url, parseQueryString, slashesDenoteHost);
  return u;
}

Url.prototype.parse = function(url, parseQueryString, slashesDenoteHost) {
  if (!isString(url)) {
    throw new TypeError("Parameter 'url' must be a string, not " + typeof url);
  }

  var rest = url;

  // trim before proceeding.
  // This is to support parse stuff like "  http://foo.com  \n"
  rest = rest.trim();

  var proto = protocolPattern.exec(rest);
  if (proto) {
    proto = proto[0];
    var lowerProto = proto.toLowerCase();
    this.protocol = lowerProto;
    rest = rest.substr(proto.length);
  }

  // figure out if it's got a host
  // user@server is *always* interpreted as a hostname, and url
  // resolution will treat //foo/bar as host=foo,path=bar because that's
  // how the browser resolves relative URLs.
  if (slashesDenoteHost || proto || rest.match(/^\/\/[^@\/]+@[^@\/]+/)) {
    var slashes = rest.substr(0, 2) === '//';
    if (slashes && !(proto && hostlessProtocol[proto])) {
      rest = rest.substr(2);
      this.slashes = true;
    }
  }

  if (!hostlessProtocol[proto] &&
      (slashes || (proto && !slashedProtocol[proto]))) {

    // there's a hostname.
    // the first instance of /, ?, ;, or # ends the host.
    //
    // If there is an @ in the hostname, then non-host chars *are* allowed
    // to the left of the last @ sign, unless some host-ending character
    // comes *before* the @-sign.
    // URLs are obnoxious.
    //
    // ex:
    // http://a@b@c/ => user:a@b host:c
    // http://a@b?@c => user:a host:c path:/?@c

    // v0.12 TODO(isaacs): This is not quite how Chrome does things.
    // Review our test case against browsers more comprehensively.

    // find the first instance of any hostEndingChars
    var hostEnd = -1;
    for (var i = 0; i < hostEndingChars.length; i++) {
      var hec = rest.indexOf(hostEndingChars[i]);
      if (hec !== -1 && (hostEnd === -1 || hec < hostEnd))
        hostEnd = hec;
    }

    // at this point, either we have an explicit point where the
    // auth portion cannot go past, or the last @ char is the decider.
    var auth, atSign;
    if (hostEnd === -1) {
      // atSign can be anywhere.
      atSign = rest.lastIndexOf('@');
    } else {
      // atSign must be in auth portion.
      // http://a@b/c@d => host:b auth:a path:/c@d
      atSign = rest.lastIndexOf('@', hostEnd);
    }

    // Now we have a portion which is definitely the auth.
    // Pull that off.
    if (atSign !== -1) {
      auth = rest.slice(0, atSign);
      rest = rest.slice(atSign + 1);
      this.auth = decodeURIComponent(auth);
    }

    // the host is the remaining to the left of the first non-host char
    hostEnd = -1;
    for (var i = 0; i < nonHostChars.length; i++) {
      var hec = rest.indexOf(nonHostChars[i]);
      if (hec !== -1 && (hostEnd === -1 || hec < hostEnd))
        hostEnd = hec;
    }
    // if we still have not hit it, then the entire thing is a host.
    if (hostEnd === -1)
      hostEnd = rest.length;

    this.host = rest.slice(0, hostEnd);
    rest = rest.slice(hostEnd);

    // pull out port.
    this.parseHost();

    // we've indicated that there is a hostname,
    // so even if it's empty, it has to be present.
    this.hostname = this.hostname || '';

    // if hostname begins with [ and ends with ]
    // assume that it's an IPv6 address.
    var ipv6Hostname = this.hostname[0] === '[' &&
        this.hostname[this.hostname.length - 1] === ']';

    // validate a little.
    if (!ipv6Hostname) {
      var hostparts = this.hostname.split(/\./);
      for (var i = 0, l = hostparts.length; i < l; i++) {
        var part = hostparts[i];
        if (!part) continue;
        if (!part.match(hostnamePartPattern)) {
          var newpart = '';
          for (var j = 0, k = part.length; j < k; j++) {
            if (part.charCodeAt(j) > 127) {
              // we replace non-ASCII char with a temporary placeholder
              // we need this to make sure size of hostname is not
              // broken by replacing non-ASCII by nothing
              newpart += 'x';
            } else {
              newpart += part[j];
            }
          }
          // we test again with ASCII char only
          if (!newpart.match(hostnamePartPattern)) {
            var validParts = hostparts.slice(0, i);
            var notHost = hostparts.slice(i + 1);
            var bit = part.match(hostnamePartStart);
            if (bit) {
              validParts.push(bit[1]);
              notHost.unshift(bit[2]);
            }
            if (notHost.length) {
              rest = '/' + notHost.join('.') + rest;
            }
            this.hostname = validParts.join('.');
            break;
          }
        }
      }
    }

    if (this.hostname.length > hostnameMaxLen) {
      this.hostname = '';
    } else {
      // hostnames are always lower case.
      this.hostname = this.hostname.toLowerCase();
    }

    if (!ipv6Hostname) {
      // IDNA Support: Returns a puny coded representation of "domain".
      // It only converts the part of the domain name that
      // has non ASCII characters. I.e. it dosent matter if
      // you call it with a domain that already is in ASCII.
      var domainArray = this.hostname.split('.');
      var newOut = [];
      for (var i = 0; i < domainArray.length; ++i) {
        var s = domainArray[i];
        newOut.push(s.match(/[^A-Za-z0-9_-]/) ?
            'xn--' + punycode.encode(s) : s);
      }
      this.hostname = newOut.join('.');
    }

    var p = this.port ? ':' + this.port : '';
    var h = this.hostname || '';
    this.host = h + p;
    this.href += this.host;

    // strip [ and ] from the hostname
    // the host field still retains them, though
    if (ipv6Hostname) {
      this.hostname = this.hostname.substr(1, this.hostname.length - 2);
      if (rest[0] !== '/') {
        rest = '/' + rest;
      }
    }
  }

  // now rest is set to the post-host stuff.
  // chop off any delim chars.
  if (!unsafeProtocol[lowerProto]) {

    // First, make 100% sure that any "autoEscape" chars get
    // escaped, even if encodeURIComponent doesn't think they
    // need to be.
    for (var i = 0, l = autoEscape.length; i < l; i++) {
      var ae = autoEscape[i];
      var esc = encodeURIComponent(ae);
      if (esc === ae) {
        esc = escape(ae);
      }
      rest = rest.split(ae).join(esc);
    }
  }


  // chop off from the tail first.
  var hash = rest.indexOf('#');
  if (hash !== -1) {
    // got a fragment string.
    this.hash = rest.substr(hash);
    rest = rest.slice(0, hash);
  }
  var qm = rest.indexOf('?');
  if (qm !== -1) {
    this.search = rest.substr(qm);
    this.query = rest.substr(qm + 1);
    if (parseQueryString) {
      this.query = querystring.parse(this.query);
    }
    rest = rest.slice(0, qm);
  } else if (parseQueryString) {
    // no query string, but parseQueryString still requested
    this.search = '';
    this.query = {};
  }
  if (rest) this.pathname = rest;
  if (slashedProtocol[lowerProto] &&
      this.hostname && !this.pathname) {
    this.pathname = '/';
  }

  //to support http.request
  if (this.pathname || this.search) {
    var p = this.pathname || '';
    var s = this.search || '';
    this.path = p + s;
  }

  // finally, reconstruct the href based on what has been validated.
  this.href = this.format();
  return this;
};

// format a parsed object into a url string
function urlFormat(obj) {
  // ensure it's an object, and not a string url.
  // If it's an obj, this is a no-op.
  // this way, you can call url_format() on strings
  // to clean up potentially wonky urls.
  if (isString(obj)) obj = urlParse(obj);
  if (!(obj instanceof Url)) return Url.prototype.format.call(obj);
  return obj.format();
}

Url.prototype.format = function() {
  var auth = this.auth || '';
  if (auth) {
    auth = encodeURIComponent(auth);
    auth = auth.replace(/%3A/i, ':');
    auth += '@';
  }

  var protocol = this.protocol || '',
      pathname = this.pathname || '',
      hash = this.hash || '',
      host = false,
      query = '';

  if (this.host) {
    host = auth + this.host;
  } else if (this.hostname) {
    host = auth + (this.hostname.indexOf(':') === -1 ?
        this.hostname :
        '[' + this.hostname + ']');
    if (this.port) {
      host += ':' + this.port;
    }
  }

  if (this.query &&
      isObject(this.query) &&
      Object.keys(this.query).length) {
    query = querystring.stringify(this.query);
  }

  var search = this.search || (query && ('?' + query)) || '';

  if (protocol && protocol.substr(-1) !== ':') protocol += ':';

  // only the slashedProtocols get the //.  Not mailto:, xmpp:, etc.
  // unless they had them to begin with.
  if (this.slashes ||
      (!protocol || slashedProtocol[protocol]) && host !== false) {
    host = '//' + (host || '');
    if (pathname && pathname.charAt(0) !== '/') pathname = '/' + pathname;
  } else if (!host) {
    host = '';
  }

  if (hash && hash.charAt(0) !== '#') hash = '#' + hash;
  if (search && search.charAt(0) !== '?') search = '?' + search;

  pathname = pathname.replace(/[?#]/g, function(match) {
    return encodeURIComponent(match);
  });
  search = search.replace('#', '%23');

  return protocol + host + pathname + search + hash;
};

function urlResolve(source, relative) {
  return urlParse(source, false, true).resolve(relative);
}

Url.prototype.resolve = function(relative) {
  return this.resolveObject(urlParse(relative, false, true)).format();
};

function urlResolveObject(source, relative) {
  if (!source) return relative;
  return urlParse(source, false, true).resolveObject(relative);
}

Url.prototype.resolveObject = function(relative) {
  if (isString(relative)) {
    var rel = new Url();
    rel.parse(relative, false, true);
    relative = rel;
  }

  var result = new Url();
  Object.keys(this).forEach(function(k) {
    result[k] = this[k];
  }, this);

  // hash is always overridden, no matter what.
  // even href="" will remove it.
  result.hash = relative.hash;

  // if the relative url is empty, then there's nothing left to do here.
  if (relative.href === '') {
    result.href = result.format();
    return result;
  }

  // hrefs like //foo/bar always cut to the protocol.
  if (relative.slashes && !relative.protocol) {
    // take everything except the protocol from relative
    Object.keys(relative).forEach(function(k) {
      if (k !== 'protocol')
        result[k] = relative[k];
    });

    //urlParse appends trailing / to urls like http://www.example.com
    if (slashedProtocol[result.protocol] &&
        result.hostname && !result.pathname) {
      result.path = result.pathname = '/';
    }

    result.href = result.format();
    return result;
  }

  if (relative.protocol && relative.protocol !== result.protocol) {
    // if it's a known url protocol, then changing
    // the protocol does weird things
    // first, if it's not file:, then we MUST have a host,
    // and if there was a path
    // to begin with, then we MUST have a path.
    // if it is file:, then the host is dropped,
    // because that's known to be hostless.
    // anything else is assumed to be absolute.
    if (!slashedProtocol[relative.protocol]) {
      Object.keys(relative).forEach(function(k) {
        result[k] = relative[k];
      });
      result.href = result.format();
      return result;
    }

    result.protocol = relative.protocol;
    if (!relative.host && !hostlessProtocol[relative.protocol]) {
      var relPath = (relative.pathname || '').split('/');
      while (relPath.length && !(relative.host = relPath.shift()));
      if (!relative.host) relative.host = '';
      if (!relative.hostname) relative.hostname = '';
      if (relPath[0] !== '') relPath.unshift('');
      if (relPath.length < 2) relPath.unshift('');
      result.pathname = relPath.join('/');
    } else {
      result.pathname = relative.pathname;
    }
    result.search = relative.search;
    result.query = relative.query;
    result.host = relative.host || '';
    result.auth = relative.auth;
    result.hostname = relative.hostname || relative.host;
    result.port = relative.port;
    // to support http.request
    if (result.pathname || result.search) {
      var p = result.pathname || '';
      var s = result.search || '';
      result.path = p + s;
    }
    result.slashes = result.slashes || relative.slashes;
    result.href = result.format();
    return result;
  }

  var isSourceAbs = (result.pathname && result.pathname.charAt(0) === '/'),
      isRelAbs = (
          relative.host ||
          relative.pathname && relative.pathname.charAt(0) === '/'
      ),
      mustEndAbs = (isRelAbs || isSourceAbs ||
                    (result.host && relative.pathname)),
      removeAllDots = mustEndAbs,
      srcPath = result.pathname && result.pathname.split('/') || [],
      relPath = relative.pathname && relative.pathname.split('/') || [],
      psychotic = result.protocol && !slashedProtocol[result.protocol];

  // if the url is a non-slashed url, then relative
  // links like ../.. should be able
  // to crawl up to the hostname, as well.  This is strange.
  // result.protocol has already been set by now.
  // Later on, put the first path part into the host field.
  if (psychotic) {
    result.hostname = '';
    result.port = null;
    if (result.host) {
      if (srcPath[0] === '') srcPath[0] = result.host;
      else srcPath.unshift(result.host);
    }
    result.host = '';
    if (relative.protocol) {
      relative.hostname = null;
      relative.port = null;
      if (relative.host) {
        if (relPath[0] === '') relPath[0] = relative.host;
        else relPath.unshift(relative.host);
      }
      relative.host = null;
    }
    mustEndAbs = mustEndAbs && (relPath[0] === '' || srcPath[0] === '');
  }

  if (isRelAbs) {
    // it's absolute.
    result.host = (relative.host || relative.host === '') ?
                  relative.host : result.host;
    result.hostname = (relative.hostname || relative.hostname === '') ?
                      relative.hostname : result.hostname;
    result.search = relative.search;
    result.query = relative.query;
    srcPath = relPath;
    // fall through to the dot-handling below.
  } else if (relPath.length) {
    // it's relative
    // throw away the existing file, and take the new path instead.
    if (!srcPath) srcPath = [];
    srcPath.pop();
    srcPath = srcPath.concat(relPath);
    result.search = relative.search;
    result.query = relative.query;
  } else if (!isNullOrUndefined(relative.search)) {
    // just pull out the search.
    // like href='?foo'.
    // Put this after the other two cases because it simplifies the booleans
    if (psychotic) {
      result.hostname = result.host = srcPath.shift();
      //occationaly the auth can get stuck only in host
      //this especialy happens in cases like
      //url.resolveObject('mailto:local1@domain1', 'local2@domain2')
      var authInHost = result.host && result.host.indexOf('@') > 0 ?
                       result.host.split('@') : false;
      if (authInHost) {
        result.auth = authInHost.shift();
        result.host = result.hostname = authInHost.shift();
      }
    }
    result.search = relative.search;
    result.query = relative.query;
    //to support http.request
    if (!isNull(result.pathname) || !isNull(result.search)) {
      result.path = (result.pathname ? result.pathname : '') +
                    (result.search ? result.search : '');
    }
    result.href = result.format();
    return result;
  }

  if (!srcPath.length) {
    // no path at all.  easy.
    // we've already handled the other stuff above.
    result.pathname = null;
    //to support http.request
    if (result.search) {
      result.path = '/' + result.search;
    } else {
      result.path = null;
    }
    result.href = result.format();
    return result;
  }

  // if a url ENDs in . or .., then it must get a trailing slash.
  // however, if it ends in anything else non-slashy,
  // then it must NOT get a trailing slash.
  var last = srcPath.slice(-1)[0];
  var hasTrailingSlash = (
      (result.host || relative.host) && (last === '.' || last === '..') ||
      last === '');

  // strip single dots, resolve double dots to parent dir
  // if the path tries to go above the root, `up` ends up > 0
  var up = 0;
  for (var i = srcPath.length; i >= 0; i--) {
    last = srcPath[i];
    if (last == '.') {
      srcPath.splice(i, 1);
    } else if (last === '..') {
      srcPath.splice(i, 1);
      up++;
    } else if (up) {
      srcPath.splice(i, 1);
      up--;
    }
  }

  // if the path is allowed to go above the root, restore leading ..s
  if (!mustEndAbs && !removeAllDots) {
    for (; up--; up) {
      srcPath.unshift('..');
    }
  }

  if (mustEndAbs && srcPath[0] !== '' &&
      (!srcPath[0] || srcPath[0].charAt(0) !== '/')) {
    srcPath.unshift('');
  }

  if (hasTrailingSlash && (srcPath.join('/').substr(-1) !== '/')) {
    srcPath.push('');
  }

  var isAbsolute = srcPath[0] === '' ||
      (srcPath[0] && srcPath[0].charAt(0) === '/');

  // put the host back
  if (psychotic) {
    result.hostname = result.host = isAbsolute ? '' :
                                    srcPath.length ? srcPath.shift() : '';
    //occationaly the auth can get stuck only in host
    //this especialy happens in cases like
    //url.resolveObject('mailto:local1@domain1', 'local2@domain2')
    var authInHost = result.host && result.host.indexOf('@') > 0 ?
                     result.host.split('@') : false;
    if (authInHost) {
      result.auth = authInHost.shift();
      result.host = result.hostname = authInHost.shift();
    }
  }

  mustEndAbs = mustEndAbs || (result.host && srcPath.length);

  if (mustEndAbs && !isAbsolute) {
    srcPath.unshift('');
  }

  if (!srcPath.length) {
    result.pathname = null;
    result.path = null;
  } else {
    result.pathname = srcPath.join('/');
  }

  //to support request.http
  if (!isNull(result.pathname) || !isNull(result.search)) {
    result.path = (result.pathname ? result.pathname : '') +
                  (result.search ? result.search : '');
  }
  result.auth = relative.auth || result.auth;
  result.slashes = result.slashes || relative.slashes;
  result.href = result.format();
  return result;
};

Url.prototype.parseHost = function() {
  var host = this.host;
  var port = portPattern.exec(host);
  if (port) {
    port = port[0];
    if (port !== ':') {
      this.port = port.substr(1);
    }
    host = host.substr(0, host.length - port.length);
  }
  if (host) this.hostname = host;
};

function isString(arg) {
  return typeof arg === "string";
}

function isObject(arg) {
  return typeof arg === 'object' && arg !== null;
}

function isNull(arg) {
  return arg === null;
}
function isNullOrUndefined(arg) {
  return  arg == null;
}

},{"punycode":142,"querystring":125}],
"127":[function(require,module,exports){
module.exports = function isBuffer(arg) {
  return arg && typeof arg === 'object'
    && typeof arg.copy === 'function'
    && typeof arg.fill === 'function'
    && typeof arg.readUInt8 === 'function';
}
},{}],
"128":[function(require,module,exports){
(function (process,global){
// Copyright Joyent, Inc. and other Node contributors.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the
// following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
// OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
// USE OR OTHER DEALINGS IN THE SOFTWARE.

var formatRegExp = /%[sdj%]/g;
exports.format = function(f) {
  if (!isString(f)) {
    var objects = [];
    for (var i = 0; i < arguments.length; i++) {
      objects.push(inspect(arguments[i]));
    }
    return objects.join(' ');
  }

  var i = 1;
  var args = arguments;
  var len = args.length;
  var str = String(f).replace(formatRegExp, function(x) {
    if (x === '%%') return '%';
    if (i >= len) return x;
    switch (x) {
      case '%s': return String(args[i++]);
      case '%d': return Number(args[i++]);
      case '%j':
        try {
          return JSON.stringify(args[i++]);
        } catch (_) {
          return '[Circular]';
        }
      default:
        return x;
    }
  });
  for (var x = args[i]; i < len; x = args[++i]) {
    if (isNull(x) || !isObject(x)) {
      str += ' ' + x;
    } else {
      str += ' ' + inspect(x);
    }
  }
  return str;
};


// Mark that a method should not be used.
// Returns a modified function which warns once by default.
// If --no-deprecation is set, then it is a no-op.
exports.deprecate = function(fn, msg) {
  // Allow for deprecating things in the process of starting up.
  if (isUndefined(global.process)) {
    return function() {
      return exports.deprecate(fn, msg).apply(this, arguments);
    };
  }

  if (process.noDeprecation === true) {
    return fn;
  }

  var warned = false;
  function deprecated() {
    if (!warned) {
      if (process.throwDeprecation) {
        throw new Error(msg);
      } else if (process.traceDeprecation) {
        void 0;
      } else {
        void 0;
      }
      warned = true;
    }
    return fn.apply(this, arguments);
  }

  return deprecated;
};


var debugs = {};
var debugEnviron;
exports.debuglog = function(set) {
  if (isUndefined(debugEnviron))
    debugEnviron = process.env.NODE_DEBUG || '';
  set = set.toUpperCase();
  if (!debugs[set]) {
    if (new RegExp('\\b' + set + '\\b', 'i').test(debugEnviron)) {
      var pid = process.pid;
      debugs[set] = function() {
        var msg = exports.format.apply(exports, arguments);
        void 0;
      };
    } else {
      debugs[set] = function() {};
    }
  }
  return debugs[set];
};


/**
 * Echos the value of a value. Trys to print the value out
 * in the best way possible given the different types.
 *
 * @param {Object} obj The object to print out.
 * @param {Object} opts Optional options object that alters the output.
 */
/* legacy: obj, showHidden, depth, colors*/
function inspect(obj, opts) {
  // default options
  var ctx = {
    seen: [],
    stylize: stylizeNoColor
  };
  // legacy...
  if (arguments.length >= 3) ctx.depth = arguments[2];
  if (arguments.length >= 4) ctx.colors = arguments[3];
  if (isBoolean(opts)) {
    // legacy...
    ctx.showHidden = opts;
  } else if (opts) {
    // got an "options" object
    exports._extend(ctx, opts);
  }
  // set default options
  if (isUndefined(ctx.showHidden)) ctx.showHidden = false;
  if (isUndefined(ctx.depth)) ctx.depth = 2;
  if (isUndefined(ctx.colors)) ctx.colors = false;
  if (isUndefined(ctx.customInspect)) ctx.customInspect = true;
  if (ctx.colors) ctx.stylize = stylizeWithColor;
  return formatValue(ctx, obj, ctx.depth);
}
exports.inspect = inspect;


// http://en.wikipedia.org/wiki/ANSI_escape_code#graphics
inspect.colors = {
  'bold' : [1, 22],
  'italic' : [3, 23],
  'underline' : [4, 24],
  'inverse' : [7, 27],
  'white' : [37, 39],
  'grey' : [90, 39],
  'black' : [30, 39],
  'blue' : [34, 39],
  'cyan' : [36, 39],
  'green' : [32, 39],
  'magenta' : [35, 39],
  'red' : [31, 39],
  'yellow' : [33, 39]
};

// Don't use 'blue' not visible on cmd.exe
inspect.styles = {
  'special': 'cyan',
  'number': 'yellow',
  'boolean': 'yellow',
  'undefined': 'grey',
  'null': 'bold',
  'string': 'green',
  'date': 'magenta',
  // "name": intentionally not styling
  'regexp': 'red'
};


function stylizeWithColor(str, styleType) {
  var style = inspect.styles[styleType];

  if (style) {
    return '\u001b[' + inspect.colors[style][0] + 'm' + str +
           '\u001b[' + inspect.colors[style][1] + 'm';
  } else {
    return str;
  }
}


function stylizeNoColor(str, styleType) {
  return str;
}


function arrayToHash(array) {
  var hash = {};

  array.forEach(function(val, idx) {
    hash[val] = true;
  });

  return hash;
}


function formatValue(ctx, value, recurseTimes) {
  // Provide a hook for user-specified inspect functions.
  // Check that value is an object with an inspect function on it
  if (ctx.customInspect &&
      value &&
      isFunction(value.inspect) &&
      // Filter out the util module, it's inspect function is special
      value.inspect !== exports.inspect &&
      // Also filter out any prototype objects using the circular check.
      !(value.constructor && value.constructor.prototype === value)) {
    var ret = value.inspect(recurseTimes, ctx);
    if (!isString(ret)) {
      ret = formatValue(ctx, ret, recurseTimes);
    }
    return ret;
  }

  // Primitive types cannot have properties
  var primitive = formatPrimitive(ctx, value);
  if (primitive) {
    return primitive;
  }

  // Look up the keys of the object.
  var keys = Object.keys(value);
  var visibleKeys = arrayToHash(keys);

  if (ctx.showHidden) {
    keys = Object.getOwnPropertyNames(value);
  }

  // IE doesn't make error fields non-enumerable
  // http://msdn.microsoft.com/en-us/library/ie/dww52sbt(v=vs.94).aspx
  if (isError(value)
      && (keys.indexOf('message') >= 0 || keys.indexOf('description') >= 0)) {
    return formatError(value);
  }

  // Some type of object without properties can be shortcutted.
  if (keys.length === 0) {
    if (isFunction(value)) {
      var name = value.name ? ': ' + value.name : '';
      return ctx.stylize('[Function' + name + ']', 'special');
    }
    if (isRegExp(value)) {
      return ctx.stylize(RegExp.prototype.toString.call(value), 'regexp');
    }
    if (isDate(value)) {
      return ctx.stylize(Date.prototype.toString.call(value), 'date');
    }
    if (isError(value)) {
      return formatError(value);
    }
  }

  var base = '', array = false, braces = ['{', '}'];

  // Make Array say that they are Array
  if (isArray(value)) {
    array = true;
    braces = ['[', ']'];
  }

  // Make functions say that they are functions
  if (isFunction(value)) {
    var n = value.name ? ': ' + value.name : '';
    base = ' [Function' + n + ']';
  }

  // Make RegExps say that they are RegExps
  if (isRegExp(value)) {
    base = ' ' + RegExp.prototype.toString.call(value);
  }

  // Make dates with properties first say the date
  if (isDate(value)) {
    base = ' ' + Date.prototype.toUTCString.call(value);
  }

  // Make error with message first say the error
  if (isError(value)) {
    base = ' ' + formatError(value);
  }

  if (keys.length === 0 && (!array || value.length == 0)) {
    return braces[0] + base + braces[1];
  }

  if (recurseTimes < 0) {
    if (isRegExp(value)) {
      return ctx.stylize(RegExp.prototype.toString.call(value), 'regexp');
    } else {
      return ctx.stylize('[Object]', 'special');
    }
  }

  ctx.seen.push(value);

  var output;
  if (array) {
    output = formatArray(ctx, value, recurseTimes, visibleKeys, keys);
  } else {
    output = keys.map(function(key) {
      return formatProperty(ctx, value, recurseTimes, visibleKeys, key, array);
    });
  }

  ctx.seen.pop();

  return reduceToSingleString(output, base, braces);
}


function formatPrimitive(ctx, value) {
  if (isUndefined(value))
    return ctx.stylize('undefined', 'undefined');
  if (isString(value)) {
    var simple = '\'' + JSON.stringify(value).replace(/^"|"$/g, '')
                                             .replace(/'/g, "\\'")
                                             .replace(/\\"/g, '"') + '\'';
    return ctx.stylize(simple, 'string');
  }
  if (isNumber(value))
    return ctx.stylize('' + value, 'number');
  if (isBoolean(value))
    return ctx.stylize('' + value, 'boolean');
  // For some reason typeof null is "object", so special case here.
  if (isNull(value))
    return ctx.stylize('null', 'null');
}


function formatError(value) {
  return '[' + Error.prototype.toString.call(value) + ']';
}


function formatArray(ctx, value, recurseTimes, visibleKeys, keys) {
  var output = [];
  for (var i = 0, l = value.length; i < l; ++i) {
    if (hasOwnProperty(value, String(i))) {
      output.push(formatProperty(ctx, value, recurseTimes, visibleKeys,
          String(i), true));
    } else {
      output.push('');
    }
  }
  keys.forEach(function(key) {
    if (!key.match(/^\d+$/)) {
      output.push(formatProperty(ctx, value, recurseTimes, visibleKeys,
          key, true));
    }
  });
  return output;
}


function formatProperty(ctx, value, recurseTimes, visibleKeys, key, array) {
  var name, str, desc;
  desc = Object.getOwnPropertyDescriptor(value, key) || { value: value[key] };
  if (desc.get) {
    if (desc.set) {
      str = ctx.stylize('[Getter/Setter]', 'special');
    } else {
      str = ctx.stylize('[Getter]', 'special');
    }
  } else {
    if (desc.set) {
      str = ctx.stylize('[Setter]', 'special');
    }
  }
  if (!hasOwnProperty(visibleKeys, key)) {
    name = '[' + key + ']';
  }
  if (!str) {
    if (ctx.seen.indexOf(desc.value) < 0) {
      if (isNull(recurseTimes)) {
        str = formatValue(ctx, desc.value, null);
      } else {
        str = formatValue(ctx, desc.value, recurseTimes - 1);
      }
      if (str.indexOf('\n') > -1) {
        if (array) {
          str = str.split('\n').map(function(line) {
            return '  ' + line;
          }).join('\n').substr(2);
        } else {
          str = '\n' + str.split('\n').map(function(line) {
            return '   ' + line;
          }).join('\n');
        }
      }
    } else {
      str = ctx.stylize('[Circular]', 'special');
    }
  }
  if (isUndefined(name)) {
    if (array && key.match(/^\d+$/)) {
      return str;
    }
    name = JSON.stringify('' + key);
    if (name.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/)) {
      name = name.substr(1, name.length - 2);
      name = ctx.stylize(name, 'name');
    } else {
      name = name.replace(/'/g, "\\'")
                 .replace(/\\"/g, '"')
                 .replace(/(^"|"$)/g, "'");
      name = ctx.stylize(name, 'string');
    }
  }

  return name + ': ' + str;
}


function reduceToSingleString(output, base, braces) {
  var numLinesEst = 0;
  var length = output.reduce(function(prev, cur) {
    numLinesEst++;
    if (cur.indexOf('\n') >= 0) numLinesEst++;
    return prev + cur.replace(/\u001b\[\d\d?m/g, '').length + 1;
  }, 0);

  if (length > 60) {
    return braces[0] +
           (base === '' ? '' : base + '\n ') +
           ' ' +
           output.join(',\n  ') +
           ' ' +
           braces[1];
  }

  return braces[0] + base + ' ' + output.join(', ') + ' ' + braces[1];
}


// NOTE: These type checking functions intentionally don't use `instanceof`
// because it is fragile and can be easily faked with `Object.create()`.
function isArray(ar) {
  return Array.isArray(ar);
}
exports.isArray = isArray;

function isBoolean(arg) {
  return typeof arg === 'boolean';
}
exports.isBoolean = isBoolean;

function isNull(arg) {
  return arg === null;
}
exports.isNull = isNull;

function isNullOrUndefined(arg) {
  return arg == null;
}
exports.isNullOrUndefined = isNullOrUndefined;

function isNumber(arg) {
  return typeof arg === 'number';
}
exports.isNumber = isNumber;

function isString(arg) {
  return typeof arg === 'string';
}
exports.isString = isString;

function isSymbol(arg) {
  return typeof arg === 'symbol';
}
exports.isSymbol = isSymbol;

function isUndefined(arg) {
  return arg === void 0;
}
exports.isUndefined = isUndefined;

function isRegExp(re) {
  return isObject(re) && objectToString(re) === '[object RegExp]';
}
exports.isRegExp = isRegExp;

function isObject(arg) {
  return typeof arg === 'object' && arg !== null;
}
exports.isObject = isObject;

function isDate(d) {
  return isObject(d) && objectToString(d) === '[object Date]';
}
exports.isDate = isDate;

function isError(e) {
  return isObject(e) &&
      (objectToString(e) === '[object Error]' || e instanceof Error);
}
exports.isError = isError;

function isFunction(arg) {
  return typeof arg === 'function';
}
exports.isFunction = isFunction;

function isPrimitive(arg) {
  return arg === null ||
         typeof arg === 'boolean' ||
         typeof arg === 'number' ||
         typeof arg === 'string' ||
         typeof arg === 'symbol' ||  // ES6 symbol
         typeof arg === 'undefined';
}
exports.isPrimitive = isPrimitive;

exports.isBuffer = require('./support/isBuffer');

function objectToString(o) {
  return Object.prototype.toString.call(o);
}


function pad(n) {
  return n < 10 ? '0' + n.toString(10) : n.toString(10);
}


var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep',
              'Oct', 'Nov', 'Dec'];

// 26 Feb 16:19:34
function timestamp() {
  var d = new Date();
  var time = [pad(d.getHours()),
              pad(d.getMinutes()),
              pad(d.getSeconds())].join(':');
  return [d.getDate(), months[d.getMonth()], time].join(' ');
}


// log is just a thin wrapper to console.log that prepends a timestamp
exports.log = function() {
  void 0;
};


/**
 * Inherit the prototype methods from one constructor into another.
 *
 * The Function.prototype.inherits from lang.js rewritten as a standalone
 * function (not on Function.prototype). NOTE: If this file is to be loaded
 * during bootstrapping this function needs to be rewritten using some native
 * functions as prototype setup using normal JavaScript does not work as
 * expected during bootstrapping (see mirror.js in r114903).
 *
 * @param {function} ctor Constructor function which needs to inherit the
 *     prototype.
 * @param {function} superCtor Constructor function to inherit prototype from.
 */
exports.inherits = require('inherits');

exports._extend = function(origin, add) {
  // Don't do anything if add isn't an object
  if (!add || !isObject(add)) return origin;

  var keys = Object.keys(add);
  var i = keys.length;
  while (i--) {
    origin[keys[i]] = add[keys[i]];
  }
  return origin;
};

function hasOwnProperty(obj, prop) {
  return Object.prototype.hasOwnProperty.call(obj, prop);
}

}).call(this,require('_process'),typeof global !== "undefined" ? global : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : {})
},{"./support/isBuffer":127,"_process":122,"inherits":121}],
"133":[function(require,module,exports){
var events  = require("events");
var util    = require("util");

/*
* This class a key/value cache on memory.
* A timeout will be added to each entry.
* When a timeout happens for a single entry, the event 'expired'
* will be rised with the pair key/value as argument.
* When an entry was query or updated, its timeout will be reseted.
* @param options {object} Optional configuration options.
*   - timeout               {number}  Optional. Specifies in ms the default timeout for each entry. Default 60000 ms.
*   - doesNotRenewTimeout   {boolean} Optional. Specifies if entries's timeout should be reseted after each query or update. Default false.
*   - timeoutDisabled       {boolean} Optional. Enable/diable timeout feature. If timeout feature is desable, items will not expire. Default false.
* @api public
*/
var Cache = function(options) {

    if (typeof options== 'number') {
        options = { timeout: options};
    } else {
        options = options || {};
    }

    var self = this;        // Self reference
    var cache = {};         // Entries by key
    var _length = 0;        // Internal counter of cache's entries
    var expirations = [];   // Entries sorted ascending by their expiration time and sequence.
    var sequence = 0;       // Internal counter for sorting entries within 'expirations' array.
    var timerId = null;     // Reference to timer
    var config = {          // Global configuration
        timeout: options.timeout || 60000,
        doesNotRenewTimeout: options.doesNotRenewTimeout || false,
        timeoutDisabled: options.timeoutDisabled || false
    };

    /*
    * Returns the number of entries that the cache contains.
    * @api public
    */
    Object.defineProperty(this, "length", {
      enumerable: true,
      get : function(){ return _length; }
    });


    /*
    * Returns all keys.
    * @api public
    */
    Object.defineProperty(this, "keys", {
      enumerable: true,
      get : function(){ return Object.keys(cache); }
    });

    /*
    * Inserts or updates an entry into the cache.
    * @param key        {string} Required.
    * @param value      {any}    Required.
    * @param timeout    {number} Optional. Specifies in milliseconds the timeout for this entry.
    * @api public
    */
    this.set = function (key, value, timeout) {
        var current = cache[key];
        if (current) {
            if (!config.timeoutDisabled) removeExpiration(current);
        } else {
            _length++;
        }


        var item = {
            key: key,
            value: value
        };

        cache[key] = item;

        if (!config.timeoutDisabled) {
            item.timeout = timeout || config.timeout;
            addExpiration(item);
        }
    };

    /*
    * Removes an entry from the cache.
    * @param key    {string} Required.
    * @api public
    */
    this.remove =function (key) {
        var item = cache[key];
        if (!item) return null;

        _length --;
        if (!config.timeoutDisabled) removeExpiration(item);
        delete cache[key];
        return item.value;
    };

    /*
    * Gets an entry's value by its key.
    * @param key    {string}    Required.
    * @return       {any}       Returns entry's value or null if entry was not found
    * @api public
    */
    this.get = function (key) {
        var item = cache[key];
        if (item) {
            if (!config.timeoutDisabled && !config.doesNotRenewTimeout) {
                removeExpiration(item);
                addExpiration(item);
            }
            return item.value;
        }
        return null;
    };

    /*
    * Removes all entries from the cache
    * @public api
    */
    this.clean = function () {
        if (timerId) {
            clearTimeout(timerId);
            timerId = null;
        }

        cache = {};
        expirations = [];
        _length = 0;
    };

    // adds an entry to expirations array
    var addExpiration = function (item) {
        item.expires = new Date().getTime() + item.timeout;
        item.sequence = sequence++;

        var index = binaryInsert(item, itemComparer);
        if (index === 0) setItemTimeout(item);
    };

    // removes an entry from expirations array
    var removeExpiration = function (item) {
        var index = binarySearch(item);
        if (index >= 0) {
            if (index === 0 && expirations.length > 1) setItemTimeout(expirations[1]);
            expirations.splice(index, 1);
        }
    };

    // sets expiration timer for an item
    var setItemTimeout = function (item) {
        if (timerId) {
            clearTimeout(timerId);
            timerId = null;
        }

        var timeout = item.expires - new Date().getTime();
        timerId = setTimeout(onTimer, timeout < 10 ? 10 : timeout);
    };

    // on timer event, emits one event 'expired' for each entry at expirations array that are expired.
    var onTimer = function() {
        var now = new Date().getTime();
        if (timerId) {
            clearTimeout(timerId);
            timerId = null;
        }

        var itemsToEmit = [];   // Collects all expired items


        for (var index in expirations) {

            // Gets entry from expirations cache
            var item = expirations[index];

            // Stops when find a non expired item
            if (item.expires > now) {

                // Sets timer for no expired item
                setItemTimeout(item);

                // Removes all expired entries from array
                expirations = expirations.slice(index);
                break;
            }
            // All remaining expirations may need to be removed...
            else if( index == expirations.length-1 && item.expires <= now) {
                expirations = expirations.slice(index+1);
            }

            // Adds expired entry to collection of expired items
            itemsToEmit.push(item);

            // Removes expired entry from cache
            delete cache[item.key];
        }

        // Updates length property
        _length -= itemsToEmit.length;

        // Emits 'expired' event for each expired item
        itemsToEmit.forEach( function( item ) {
            self.emit("expired", {
                key: item.key,
                value: item.value
            });
        });
    };

    // Internal function that compares two entries's timeouts
    var itemComparer = function(a, b) {
        if (a && !b) return -1;
        if (!a && b) return 1;
        if (b.expires === a.expires) {
            return a.sequence - b.sequence;
        }

        return a.expires - b.expires;
    };

    // searchs on expirations array
    var binarySearch = function (value) {
         var low = 0, up = expirations.length,  middle, result;

         while ( low <= up ) {

            middle = (low + up)  >> 1;
            result = itemComparer(value, expirations[middle]);

            if (result === 0) return middle;

            if (result > 0) {
                low = middle + 1;
            } else {
                up = middle - 1;
            }
         }

         return -1;
    };

    // inserts on expirations array
    var binaryInsert = function (value) {
         var low = 0, up = expirations.length, count = up, middle, result;

         while ( low <= up ) {

            middle = (low + up)  >> 1;
            result = itemComparer(value, expirations[middle]);

            if (result === 0) return middle;

            if (result > 0 ) {
                low = middle + 1;
            } else {
                up = middle - 1;
            }
         }

         expirations.splice(low, 0, value);
         return low>count ? count : low;
    };

};

// Cache inherits from EventEmitter
util.inherits(Cache, events.EventEmitter);

// Exports Cache class
module.exports = Cache;
},{"events":120,"util":128}],
"134":[function(require,module,exports){
/*!
 * @name JavaScript/NodeJS Merge v1.2.0
 * @author yeikos
 * @repository https://github.com/yeikos/js.merge

 * Copyright 2014 yeikos - MIT license
 * https://raw.github.com/yeikos/js.merge/master/LICENSE
 */

;(function(isNode) {

	/**
	 * Merge one or more objects 
	 * @param bool? clone
	 * @param mixed,... arguments
	 * @return object
	 */

	var Public = function(clone) {

		return merge(clone === true, false, arguments);

	}, publicName = 'merge';

	/**
	 * Merge two or more objects recursively 
	 * @param bool? clone
	 * @param mixed,... arguments
	 * @return object
	 */

	Public.recursive = function(clone) {

		return merge(clone === true, true, arguments);

	};

	/**
	 * Clone the input removing any reference
	 * @param mixed input
	 * @return mixed
	 */

	Public.clone = function(input) {

		var output = input,
			type = typeOf(input),
			index, size;

		if (type === 'array') {

			output = [];
			size = input.length;

			for (index=0;index<size;++index)

				output[index] = Public.clone(input[index]);

		} else if (type === 'object') {

			output = {};

			for (index in input)

				output[index] = Public.clone(input[index]);

		}

		return output;

	};

	/**
	 * Merge two objects recursively
	 * @param mixed input
	 * @param mixed extend
	 * @return mixed
	 */

	function merge_recursive(base, extend) {

		if (typeOf(base) !== 'object')

			return extend;

		for (var key in extend) {

			if (typeOf(base[key]) === 'object' && typeOf(extend[key]) === 'object') {

				base[key] = merge_recursive(base[key], extend[key]);

			} else {

				base[key] = extend[key];

			}

		}

		return base;

	}

	/**
	 * Merge two or more objects
	 * @param bool clone
	 * @param bool recursive
	 * @param array argv
	 * @return object
	 */

	function merge(clone, recursive, argv) {

		var result = argv[0],
			size = argv.length;

		if (clone || typeOf(result) !== 'object')

			result = {};

		for (var index=0;index<size;++index) {

			var item = argv[index],

				type = typeOf(item);

			if (type !== 'object') continue;

			for (var key in item) {

				var sitem = clone ? Public.clone(item[key]) : item[key];

				if (recursive) {

					result[key] = merge_recursive(result[key], sitem);

				} else {

					result[key] = sitem;

				}

			}

		}

		return result;

	}

	/**
	 * Get type of variable
	 * @param mixed input
	 * @return string
	 *
	 * @see http://jsperf.com/typeofvar
	 */

	function typeOf(input) {

		return ({}).toString.call(input).slice(8, -1).toLowerCase();

	}

	if (isNode) {

		module.exports = Public;

	} else {

		window[publicName] = Public;

	}

})(typeof module === 'object' && module && typeof module.exports === 'object' && module.exports);
},{}],
"135":[function(require,module,exports){
'use strict';
var url = require('url');
var punycode = require('punycode');
var queryString = require('query-string');
var prependHttp = require('prepend-http');
var sortKeys = require('sort-keys');
var objectAssign = require('object-assign');

var DEFAULT_PORTS = {
	'http:': 80,
	'https:': 443,
	'ftp:': 21
};

// protocols that always contain a `//`` bit
var slashedProtocol = {
	'http': true,
	'https': true,
	'ftp': true,
	'gopher': true,
	'file': true,
	'http:': true,
	'https:': true,
	'ftp:': true,
	'gopher:': true,
	'file:': true
};

function testQueryParameter(name, filters) {
	return filters.some(function (filter) {
		return filter instanceof RegExp ? filter.test(name) : filter === name;
	});
}

module.exports = function (str, opts) {
	opts = objectAssign({
		normalizeProtocol: true,
		stripFragment: true,
		stripWWW: true,
		removeQueryParameters: [/^utm_\w+/i],
		removeTrailingSlash: true
	}, opts);

	if (typeof str !== 'string') {
		throw new TypeError('Expected a string');
	}

	var hasRelativeProtocol = str.indexOf('//') === 0;

	// prepend protocol
	str = prependHttp(str.trim()).replace(/^\/\//, 'http://');

	var urlObj = url.parse(str);

	if (!urlObj.hostname && !urlObj.pathname) {
		throw new Error('Invalid URL');
	}

	// prevent these from being used by `url.format`
	delete urlObj.host;
	delete urlObj.query;

	// remove fragment
	if (opts.stripFragment) {
		delete urlObj.hash;
	}

	// remove default port
	var port = DEFAULT_PORTS[urlObj.protocol];
	if (Number(urlObj.port) === port) {
		delete urlObj.port;
	}

	// remove duplicate slashes
	if (urlObj.pathname) {
		urlObj.pathname = urlObj.pathname.replace(/\/{2,}/, '/');
	}

	// resolve relative paths, but only for slashed protocols
	if (slashedProtocol[urlObj.protocol]) {
		var domain = urlObj.protocol + '//' + urlObj.hostname;
		var relative = url.resolve(domain, urlObj.pathname);
		urlObj.pathname = relative.replace(domain, '');
	}

	if (urlObj.hostname) {
		// IDN to Unicode
		urlObj.hostname = punycode.toUnicode(urlObj.hostname).toLowerCase();

		// remove trailing dot
		urlObj.hostname = urlObj.hostname.replace(/\.$/, '');

		// remove `www.`
		if (opts.stripWWW) {
			urlObj.hostname = urlObj.hostname.replace(/^www\./, '');
		}
	}

	// remove URL with empty query string
	if (urlObj.search === '?') {
		delete urlObj.search;
	}

	var queryParameters = queryString.parse(urlObj.search);

	// remove query unwanted parameters
	if (Array.isArray(opts.removeQueryParameters)) {
		for (var key in queryParameters) {
			if (testQueryParameter(key, opts.removeQueryParameters)) {
				delete queryParameters[key];
			}
		}
	}

	// sort query parameters
	urlObj.search = queryString.stringify(sortKeys(queryParameters));

	// decode query parameters
	urlObj.search = decodeURIComponent(urlObj.search);

	// take advantage of many of the Node `url` normalizations
	str = url.format(urlObj);

	// remove ending `/`
	if (opts.removeTrailingSlash || urlObj.pathname === '/') {
		str = str.replace(/\/$/, '');
	}

	// restore relative protocol, if applicable
	if (hasRelativeProtocol && !opts.normalizeProtocol) {
		str = str.replace(/^http:\/\//, '//');
	}

	return str;
};

},{"object-assign":136,"prepend-http":137,"punycode":142,"query-string":138,"sort-keys":140,"url":126}],
"136":[function(require,module,exports){
'use strict';
/* eslint-disable no-unused-vars */
var hasOwnProperty = Object.prototype.hasOwnProperty;
var propIsEnumerable = Object.prototype.propertyIsEnumerable;

function toObject(val) {
	if (val === null || val === undefined) {
		throw new TypeError('Object.assign cannot be called with null or undefined');
	}

	return Object(val);
}

function shouldUseNative() {
	try {
		if (!Object.assign) {
			return false;
		}

		// Detect buggy property enumeration order in older V8 versions.

		// https://bugs.chromium.org/p/v8/issues/detail?id=4118
		var test1 = new String('abc');  // eslint-disable-line
		test1[5] = 'de';
		if (Object.getOwnPropertyNames(test1)[0] === '5') {
			return false;
		}

		// https://bugs.chromium.org/p/v8/issues/detail?id=3056
		var test2 = {};
		for (var i = 0; i < 10; i++) {
			test2['_' + String.fromCharCode(i)] = i;
		}
		var order2 = Object.getOwnPropertyNames(test2).map(function (n) {
			return test2[n];
		});
		if (order2.join('') !== '0123456789') {
			return false;
		}

		// https://bugs.chromium.org/p/v8/issues/detail?id=3056
		var test3 = {};
		'abcdefghijklmnopqrst'.split('').forEach(function (letter) {
			test3[letter] = letter;
		});
		if (Object.keys(Object.assign({}, test3)).join('') !==
				'abcdefghijklmnopqrst') {
			return false;
		}

		return true;
	} catch (e) {
		// We don't expect any of the above to throw, but better to be safe.
		return false;
	}
}

module.exports = shouldUseNative() ? Object.assign : function (target, source) {
	var from;
	var to = toObject(target);
	var symbols;

	for (var s = 1; s < arguments.length; s++) {
		from = Object(arguments[s]);

		for (var key in from) {
			if (hasOwnProperty.call(from, key)) {
				to[key] = from[key];
			}
		}

		if (Object.getOwnPropertySymbols) {
			symbols = Object.getOwnPropertySymbols(from);
			for (var i = 0; i < symbols.length; i++) {
				if (propIsEnumerable.call(from, symbols[i])) {
					to[symbols[i]] = from[symbols[i]];
				}
			}
		}
	}

	return to;
};

},{}],
"137":[function(require,module,exports){
'use strict';
module.exports = function (url) {
	if (typeof url !== 'string') {
		throw new TypeError('Expected a string, got ' + typeof url);
	}

	url = url.trim();

	if (/^\.*\/|^(?!localhost)\w+:/.test(url)) {
		return url;
	}

	return url.replace(/^(?!(?:\w+:)?\/\/)/, 'http://');
};

},{}],
"138":[function(require,module,exports){
'use strict';
var strictUriEncode = require('strict-uri-encode');
var objectAssign = require('object-assign');

function encode(value, opts) {
	if (opts.encode) {
		return opts.strict ? strictUriEncode(value) : encodeURIComponent(value);
	}

	return value;
}

exports.extract = function (str) {
	return str.split('?')[1] || '';
};

exports.parse = function (str) {
	// Create an object with no prototype
	// https://github.com/sindresorhus/query-string/issues/47
	var ret = Object.create(null);

	if (typeof str !== 'string') {
		return ret;
	}

	str = str.trim().replace(/^(\?|#|&)/, '');

	if (!str) {
		return ret;
	}

	str.split('&').forEach(function (param) {
		var parts = param.replace(/\+/g, ' ').split('=');
		// Firefox (pre 40) decodes `%3D` to `=`
		// https://github.com/sindresorhus/query-string/pull/37
		var key = parts.shift();
		var val = parts.length > 0 ? parts.join('=') : undefined;

		key = decodeURIComponent(key);

		// missing `=` should be `null`:
		// http://w3.org/TR/2012/WD-url-20120524/#collect-url-parameters
		val = val === undefined ? null : decodeURIComponent(val);

		if (ret[key] === undefined) {
			ret[key] = val;
		} else if (Array.isArray(ret[key])) {
			ret[key].push(val);
		} else {
			ret[key] = [ret[key], val];
		}
	});

	return ret;
};

exports.stringify = function (obj, opts) {
	var defaults = {
		encode: true,
		strict: true
	};

	opts = objectAssign(defaults, opts);

	return obj ? Object.keys(obj).sort().map(function (key) {
		var val = obj[key];

		if (val === undefined) {
			return '';
		}

		if (val === null) {
			return encode(key, opts);
		}

		if (Array.isArray(val)) {
			var result = [];

			val.slice().forEach(function (val2) {
				if (val2 === undefined) {
					return;
				}

				if (val2 === null) {
					result.push(encode(key, opts));
				} else {
					result.push(encode(key, opts) + '=' + encode(val2, opts));
				}
			});

			return result.join('&');
		}

		return encode(key, opts) + '=' + encode(val, opts);
	}).filter(function (x) {
		return x.length > 0;
	}).join('&') : '';
};

},{"object-assign":136,"strict-uri-encode":139}],
"139":[function(require,module,exports){
'use strict';
module.exports = function (str) {
	return encodeURIComponent(str).replace(/[!'()*]/g, function (c) {
		return '%' + c.charCodeAt(0).toString(16).toUpperCase();
	});
};

},{}],
"140":[function(require,module,exports){
'use strict';
var isPlainObj = require('is-plain-obj');

module.exports = function (obj, opts) {
	if (!isPlainObj(obj)) {
		throw new TypeError('Expected a plain object');
	}

	opts = opts || {};

	// DEPRECATED
	if (typeof opts === 'function') {
		opts = {compare: opts};
	}

	var deep = opts.deep;
	var seenInput = [];
	var seenOutput = [];

	var sortKeys = function (x) {
		var seenIndex = seenInput.indexOf(x);

		if (seenIndex !== -1) {
			return seenOutput[seenIndex];
		}

		var ret = {};
		var keys = Object.keys(x).sort(opts.compare);

		seenInput.push(x);
		seenOutput.push(ret);

		for (var i = 0; i < keys.length; i++) {
			var key = keys[i];
			var val = x[key];

			ret[key] = deep && isPlainObj(val) ? sortKeys(val) : val;
		}

		return ret;
	};

	return sortKeys(obj);
};

},{"is-plain-obj":141}],
"141":[function(require,module,exports){
'use strict';
var toString = Object.prototype.toString;

module.exports = function (x) {
	var prototype;
	return toString.call(x) === '[object Object]' && (prototype = Object.getPrototypeOf(x), prototype === null || prototype === Object.getPrototypeOf({}));
};

},{}],
"142":[function(require,module,exports){
(function (global){
/*! https://mths.be/punycode v1.3.2 by @mathias */
;(function(root) {

	/** Detect free variables */
	var freeExports = typeof exports == 'object' && exports &&
		!exports.nodeType && exports;
	var freeModule = typeof module == 'object' && module &&
		!module.nodeType && module;
	var freeGlobal = typeof global == 'object' && global;
	if (
		freeGlobal.global === freeGlobal ||
		freeGlobal.window === freeGlobal ||
		freeGlobal.self === freeGlobal
	) {
		root = freeGlobal;
	}

	/**
	 * The `punycode` object.
	 * @name punycode
	 * @type Object
	 */
	var punycode,

	/** Highest positive signed 32-bit float value */
	maxInt = 2147483647, // aka. 0x7FFFFFFF or 2^31-1

	/** Bootstring parameters */
	base = 36,
	tMin = 1,
	tMax = 26,
	skew = 38,
	damp = 700,
	initialBias = 72,
	initialN = 128, // 0x80
	delimiter = '-', // '\x2D'

	/** Regular expressions */
	regexPunycode = /^xn--/,
	regexNonASCII = /[^\x20-\x7E]/, // unprintable ASCII chars + non-ASCII chars
	regexSeparators = /[\x2E\u3002\uFF0E\uFF61]/g, // RFC 3490 separators

	/** Error messages */
	errors = {
		'overflow': 'Overflow: input needs wider integers to process',
		'not-basic': 'Illegal input >= 0x80 (not a basic code point)',
		'invalid-input': 'Invalid input'
	},

	/** Convenience shortcuts */
	baseMinusTMin = base - tMin,
	floor = Math.floor,
	stringFromCharCode = String.fromCharCode,

	/** Temporary variable */
	key;

	/*--------------------------------------------------------------------------*/

	/**
	 * A generic error utility function.
	 * @private
	 * @param {String} type The error type.
	 * @returns {Error} Throws a `RangeError` with the applicable error message.
	 */
	function error(type) {
		throw RangeError(errors[type]);
	}

	/**
	 * A generic `Array#map` utility function.
	 * @private
	 * @param {Array} array The array to iterate over.
	 * @param {Function} callback The function that gets called for every array
	 * item.
	 * @returns {Array} A new array of values returned by the callback function.
	 */
	function map(array, fn) {
		var length = array.length;
		var result = [];
		while (length--) {
			result[length] = fn(array[length]);
		}
		return result;
	}

	/**
	 * A simple `Array#map`-like wrapper to work with domain name strings or email
	 * addresses.
	 * @private
	 * @param {String} domain The domain name or email address.
	 * @param {Function} callback The function that gets called for every
	 * character.
	 * @returns {Array} A new string of characters returned by the callback
	 * function.
	 */
	function mapDomain(string, fn) {
		var parts = string.split('@');
		var result = '';
		if (parts.length > 1) {
			// In email addresses, only the domain name should be punycoded. Leave
			// the local part (i.e. everything up to `@`) intact.
			result = parts[0] + '@';
			string = parts[1];
		}
		// Avoid `split(regex)` for IE8 compatibility. See #17.
		string = string.replace(regexSeparators, '\x2E');
		var labels = string.split('.');
		var encoded = map(labels, fn).join('.');
		return result + encoded;
	}

	/**
	 * Creates an array containing the numeric code points of each Unicode
	 * character in the string. While JavaScript uses UCS-2 internally,
	 * this function will convert a pair of surrogate halves (each of which
	 * UCS-2 exposes as separate characters) into a single code point,
	 * matching UTF-16.
	 * @see `punycode.ucs2.encode`
	 * @see <https://mathiasbynens.be/notes/javascript-encoding>
	 * @memberOf punycode.ucs2
	 * @name decode
	 * @param {String} string The Unicode input string (UCS-2).
	 * @returns {Array} The new array of code points.
	 */
	function ucs2decode(string) {
		var output = [],
		    counter = 0,
		    length = string.length,
		    value,
		    extra;
		while (counter < length) {
			value = string.charCodeAt(counter++);
			if (value >= 0xD800 && value <= 0xDBFF && counter < length) {
				// high surrogate, and there is a next character
				extra = string.charCodeAt(counter++);
				if ((extra & 0xFC00) == 0xDC00) { // low surrogate
					output.push(((value & 0x3FF) << 10) + (extra & 0x3FF) + 0x10000);
				} else {
					// unmatched surrogate; only append this code unit, in case the next
					// code unit is the high surrogate of a surrogate pair
					output.push(value);
					counter--;
				}
			} else {
				output.push(value);
			}
		}
		return output;
	}

	/**
	 * Creates a string based on an array of numeric code points.
	 * @see `punycode.ucs2.decode`
	 * @memberOf punycode.ucs2
	 * @name encode
	 * @param {Array} codePoints The array of numeric code points.
	 * @returns {String} The new Unicode string (UCS-2).
	 */
	function ucs2encode(array) {
		return map(array, function(value) {
			var output = '';
			if (value > 0xFFFF) {
				value -= 0x10000;
				output += stringFromCharCode(value >>> 10 & 0x3FF | 0xD800);
				value = 0xDC00 | value & 0x3FF;
			}
			output += stringFromCharCode(value);
			return output;
		}).join('');
	}

	/**
	 * Converts a basic code point into a digit/integer.
	 * @see `digitToBasic()`
	 * @private
	 * @param {Number} codePoint The basic numeric code point value.
	 * @returns {Number} The numeric value of a basic code point (for use in
	 * representing integers) in the range `0` to `base - 1`, or `base` if
	 * the code point does not represent a value.
	 */
	function basicToDigit(codePoint) {
		if (codePoint - 48 < 10) {
			return codePoint - 22;
		}
		if (codePoint - 65 < 26) {
			return codePoint - 65;
		}
		if (codePoint - 97 < 26) {
			return codePoint - 97;
		}
		return base;
	}

	/**
	 * Converts a digit/integer into a basic code point.
	 * @see `basicToDigit()`
	 * @private
	 * @param {Number} digit The numeric value of a basic code point.
	 * @returns {Number} The basic code point whose value (when used for
	 * representing integers) is `digit`, which needs to be in the range
	 * `0` to `base - 1`. If `flag` is non-zero, the uppercase form is
	 * used; else, the lowercase form is used. The behavior is undefined
	 * if `flag` is non-zero and `digit` has no uppercase form.
	 */
	function digitToBasic(digit, flag) {
		//  0..25 map to ASCII a..z or A..Z
		// 26..35 map to ASCII 0..9
		return digit + 22 + 75 * (digit < 26) - ((flag != 0) << 5);
	}

	/**
	 * Bias adaptation function as per section 3.4 of RFC 3492.
	 * http://tools.ietf.org/html/rfc3492#section-3.4
	 * @private
	 */
	function adapt(delta, numPoints, firstTime) {
		var k = 0;
		delta = firstTime ? floor(delta / damp) : delta >> 1;
		delta += floor(delta / numPoints);
		for (/* no initialization */; delta > baseMinusTMin * tMax >> 1; k += base) {
			delta = floor(delta / baseMinusTMin);
		}
		return floor(k + (baseMinusTMin + 1) * delta / (delta + skew));
	}

	/**
	 * Converts a Punycode string of ASCII-only symbols to a string of Unicode
	 * symbols.
	 * @memberOf punycode
	 * @param {String} input The Punycode string of ASCII-only symbols.
	 * @returns {String} The resulting string of Unicode symbols.
	 */
	function decode(input) {
		// Don't use UCS-2
		var output = [],
		    inputLength = input.length,
		    out,
		    i = 0,
		    n = initialN,
		    bias = initialBias,
		    basic,
		    j,
		    index,
		    oldi,
		    w,
		    k,
		    digit,
		    t,
		    /** Cached calculation results */
		    baseMinusT;

		// Handle the basic code points: let `basic` be the number of input code
		// points before the last delimiter, or `0` if there is none, then copy
		// the first basic code points to the output.

		basic = input.lastIndexOf(delimiter);
		if (basic < 0) {
			basic = 0;
		}

		for (j = 0; j < basic; ++j) {
			// if it's not a basic code point
			if (input.charCodeAt(j) >= 0x80) {
				error('not-basic');
			}
			output.push(input.charCodeAt(j));
		}

		// Main decoding loop: start just after the last delimiter if any basic code
		// points were copied; start at the beginning otherwise.

		for (index = basic > 0 ? basic + 1 : 0; index < inputLength; /* no final expression */) {

			// `index` is the index of the next character to be consumed.
			// Decode a generalized variable-length integer into `delta`,
			// which gets added to `i`. The overflow checking is easier
			// if we increase `i` as we go, then subtract off its starting
			// value at the end to obtain `delta`.
			for (oldi = i, w = 1, k = base; /* no condition */; k += base) {

				if (index >= inputLength) {
					error('invalid-input');
				}

				digit = basicToDigit(input.charCodeAt(index++));

				if (digit >= base || digit > floor((maxInt - i) / w)) {
					error('overflow');
				}

				i += digit * w;
				t = k <= bias ? tMin : (k >= bias + tMax ? tMax : k - bias);

				if (digit < t) {
					break;
				}

				baseMinusT = base - t;
				if (w > floor(maxInt / baseMinusT)) {
					error('overflow');
				}

				w *= baseMinusT;

			}

			out = output.length + 1;
			bias = adapt(i - oldi, out, oldi == 0);

			// `i` was supposed to wrap around from `out` to `0`,
			// incrementing `n` each time, so we'll fix that now:
			if (floor(i / out) > maxInt - n) {
				error('overflow');
			}

			n += floor(i / out);
			i %= out;

			// Insert `n` at position `i` of the output
			output.splice(i++, 0, n);

		}

		return ucs2encode(output);
	}

	/**
	 * Converts a string of Unicode symbols (e.g. a domain name label) to a
	 * Punycode string of ASCII-only symbols.
	 * @memberOf punycode
	 * @param {String} input The string of Unicode symbols.
	 * @returns {String} The resulting Punycode string of ASCII-only symbols.
	 */
	function encode(input) {
		var n,
		    delta,
		    handledCPCount,
		    basicLength,
		    bias,
		    j,
		    m,
		    q,
		    k,
		    t,
		    currentValue,
		    output = [],
		    /** `inputLength` will hold the number of code points in `input`. */
		    inputLength,
		    /** Cached calculation results */
		    handledCPCountPlusOne,
		    baseMinusT,
		    qMinusT;

		// Convert the input in UCS-2 to Unicode
		input = ucs2decode(input);

		// Cache the length
		inputLength = input.length;

		// Initialize the state
		n = initialN;
		delta = 0;
		bias = initialBias;

		// Handle the basic code points
		for (j = 0; j < inputLength; ++j) {
			currentValue = input[j];
			if (currentValue < 0x80) {
				output.push(stringFromCharCode(currentValue));
			}
		}

		handledCPCount = basicLength = output.length;

		// `handledCPCount` is the number of code points that have been handled;
		// `basicLength` is the number of basic code points.

		// Finish the basic string - if it is not empty - with a delimiter
		if (basicLength) {
			output.push(delimiter);
		}

		// Main encoding loop:
		while (handledCPCount < inputLength) {

			// All non-basic code points < n have been handled already. Find the next
			// larger one:
			for (m = maxInt, j = 0; j < inputLength; ++j) {
				currentValue = input[j];
				if (currentValue >= n && currentValue < m) {
					m = currentValue;
				}
			}

			// Increase `delta` enough to advance the decoder's <n,i> state to <m,0>,
			// but guard against overflow
			handledCPCountPlusOne = handledCPCount + 1;
			if (m - n > floor((maxInt - delta) / handledCPCountPlusOne)) {
				error('overflow');
			}

			delta += (m - n) * handledCPCountPlusOne;
			n = m;

			for (j = 0; j < inputLength; ++j) {
				currentValue = input[j];

				if (currentValue < n && ++delta > maxInt) {
					error('overflow');
				}

				if (currentValue == n) {
					// Represent delta as a generalized variable-length integer
					for (q = delta, k = base; /* no condition */; k += base) {
						t = k <= bias ? tMin : (k >= bias + tMax ? tMax : k - bias);
						if (q < t) {
							break;
						}
						qMinusT = q - t;
						baseMinusT = base - t;
						output.push(
							stringFromCharCode(digitToBasic(t + qMinusT % baseMinusT, 0))
						);
						q = floor(qMinusT / baseMinusT);
					}

					output.push(stringFromCharCode(digitToBasic(q, 0)));
					bias = adapt(delta, handledCPCountPlusOne, handledCPCount == basicLength);
					delta = 0;
					++handledCPCount;
				}
			}

			++delta;
			++n;

		}
		return output.join('');
	}

	/**
	 * Converts a Punycode string representing a domain name or an email address
	 * to Unicode. Only the Punycoded parts of the input will be converted, i.e.
	 * it doesn't matter if you call it on a string that has already been
	 * converted to Unicode.
	 * @memberOf punycode
	 * @param {String} input The Punycoded domain name or email address to
	 * convert to Unicode.
	 * @returns {String} The Unicode representation of the given Punycode
	 * string.
	 */
	function toUnicode(input) {
		return mapDomain(input, function(string) {
			return regexPunycode.test(string)
				? decode(string.slice(4).toLowerCase())
				: string;
		});
	}

	/**
	 * Converts a Unicode string representing a domain name or an email address to
	 * Punycode. Only the non-ASCII parts of the domain name will be converted,
	 * i.e. it doesn't matter if you call it with a domain that's already in
	 * ASCII.
	 * @memberOf punycode
	 * @param {String} input The domain name or email address to convert, as a
	 * Unicode string.
	 * @returns {String} The Punycode representation of the given domain name or
	 * email address.
	 */
	function toASCII(input) {
		return mapDomain(input, function(string) {
			return regexNonASCII.test(string)
				? 'xn--' + encode(string)
				: string;
		});
	}

	/*--------------------------------------------------------------------------*/

	/** Define the public API */
	punycode = {
		/**
		 * A string representing the current Punycode.js version number.
		 * @memberOf punycode
		 * @type String
		 */
		'version': '1.3.2',
		/**
		 * An object of methods to convert from JavaScript's internal character
		 * representation (UCS-2) to Unicode code points, and back.
		 * @see <https://mathiasbynens.be/notes/javascript-encoding>
		 * @memberOf punycode
		 * @type Object
		 */
		'ucs2': {
			'decode': ucs2decode,
			'encode': ucs2encode
		},
		'decode': decode,
		'encode': encode,
		'toASCII': toASCII,
		'toUnicode': toUnicode
	};

	/** Expose `punycode` */
	// Some AMD build optimizers, like r.js, check for specific condition patterns
	// like the following:
	if (
		typeof define == 'function' &&
		typeof define.amd == 'object' &&
		define.amd
	) {
		define('punycode', function() {
			return punycode;
		});
	} else if (freeExports && freeModule) {
		if (module.exports == freeExports) { // in Node.js or RingoJS v0.8.0+
			freeModule.exports = punycode;
		} else { // in Narwhal or RingoJS v0.7.0-
			for (key in punycode) {
				punycode.hasOwnProperty(key) && (freeExports[key] = punycode[key]);
			}
		}
	} else { // in Rhino or a web browser
		root.punycode = punycode;
	}

}(this));

}).call(this,typeof global !== "undefined" ? global : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : {})
},{}],
"143":[function(require,module,exports){
var window = require("global/window")
var once = require("once")
var parseHeaders = require('parse-headers')

var messages = {
    "0": "Internal XMLHttpRequest Error",
    "4": "4xx Client Error",
    "5": "5xx Server Error"
}

var XHR = window.XMLHttpRequest || noop
var XDR = "withCredentials" in (new XHR()) ? XHR : window.XDomainRequest

module.exports = createXHR

function createXHR(options, callback) {
    if (typeof options === "string") {
        options = { uri: options }
    }

    options = options || {}
    callback = once(callback)

    var xhr = options.xhr || null

    if (!xhr) {
        if (options.cors || options.useXDR) {
            xhr = new XDR()
        }else{
            xhr = new XHR()
        }
    }

    var uri = xhr.url = options.uri || options.url
    var method = xhr.method = options.method || "GET"
    var body = options.body || options.data
    var headers = xhr.headers = options.headers || {}
    var sync = !!options.sync
    var isJson = false
    var key
    var load = options.response ? loadResponse : loadXhr

    if ("json" in options) {
        isJson = true
        headers["Accept"] = "application/json"
        if (method !== "GET" && method !== "HEAD") {
            headers["Content-Type"] = "application/json"
            body = JSON.stringify(options.json)
        }
    }

    xhr.onreadystatechange = readystatechange
    xhr.onload = load
    xhr.onerror = error
    // IE9 must have onprogress be set to a unique function.
    xhr.onprogress = function () {
        // IE must die
    }
    // hate IE
    xhr.ontimeout = noop
    xhr.open(method, uri, !sync)
                                    //backward compatibility
    if (options.withCredentials || (options.cors && options.withCredentials !== false)) {
        xhr.withCredentials = true
    }

    // Cannot set timeout with sync request
    if (!sync) {
        xhr.timeout = "timeout" in options ? options.timeout : 5000
    }

    if (xhr.setRequestHeader) {
        for(key in headers){
            if(headers.hasOwnProperty(key)){
                xhr.setRequestHeader(key, headers[key])
            }
        }
    } else if (options.headers) {
        throw new Error("Headers cannot be set on an XDomainRequest object")
    }

    if ("responseType" in options) {
        xhr.responseType = options.responseType
    }
    
    if ("beforeSend" in options && 
        typeof options.beforeSend === "function"
    ) {
        options.beforeSend(xhr)
    }

    xhr.send(body)

    return xhr

    function readystatechange() {
        if (xhr.readyState === 4) {
            load()
        }
    }

    function getBody() {
        // Chrome with requestType=blob throws errors arround when even testing access to responseText
        var body = null

        if (xhr.response) {
            body = xhr.response
        } else if (xhr.responseType === 'text' || !xhr.responseType) {
            body = xhr.responseText || xhr.responseXML
        }

        if (isJson) {
            try {
                body = JSON.parse(body)
            } catch (e) {}
        }

        return body
    }

    function getStatusCode() {
        return xhr.status === 1223 ? 204 : xhr.status
    }

    // if we're getting a none-ok statusCode, build & return an error
    function errorFromStatusCode(status) {
        var error = null
        if (status === 0 || (status >= 400 && status < 600)) {
            var message = (typeof body === "string" ? body : false) ||
                messages[String(status).charAt(0)]
            error = new Error(message)
            error.statusCode = status
        }

        return error
    }

    // will load the data & process the response in a special response object
    function loadResponse() {
        var status = getStatusCode()
        var error = errorFromStatusCode(status)
        var response = {
            body: getBody(),
            statusCode: status,
            statusText: xhr.statusText,
            raw: xhr
        }
        if(xhr.getAllResponseHeaders){ //remember xhr can in fact be XDR for CORS in IE
            response.headers = parseHeaders(xhr.getAllResponseHeaders())
        } else {
            response.headers = {}
        }

        callback(error, response, response.body)
    }

    // will load the data and add some response properties to the source xhr
    // and then respond with that
    function loadXhr() {
        var status = getStatusCode()
        var error = errorFromStatusCode(status)

        xhr.status = xhr.statusCode = status
        xhr.body = getBody()
        xhr.headers = parseHeaders(xhr.getAllResponseHeaders())

        callback(error, xhr, xhr.body)
    }

    function error(evt) {
        callback(evt, xhr)
    }
}


function noop() {}

},{"global/window":144,"once":145,"parse-headers":149}],
"144":[function(require,module,exports){
(function (global){
if (typeof window !== "undefined") {
    module.exports = window;
} else if (typeof global !== "undefined") {
    module.exports = global;
} else if (typeof self !== "undefined"){
    module.exports = self;
} else {
    module.exports = {};
}

}).call(this,typeof global !== "undefined" ? global : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : {})
},{}],
"145":[function(require,module,exports){
module.exports = once

once.proto = once(function () {
  Object.defineProperty(Function.prototype, 'once', {
    value: function () {
      return once(this)
    },
    configurable: true
  })
})

function once (fn) {
  var called = false
  return function () {
    if (called) return
    called = true
    return fn.apply(this, arguments)
  }
}

},{}],
"146":[function(require,module,exports){
var isFunction = require('is-function')

module.exports = forEach

var toString = Object.prototype.toString
var hasOwnProperty = Object.prototype.hasOwnProperty

function forEach(list, iterator, context) {
    if (!isFunction(iterator)) {
        throw new TypeError('iterator must be a function')
    }

    if (arguments.length < 3) {
        context = this
    }
    
    if (toString.call(list) === '[object Array]')
        forEachArray(list, iterator, context)
    else if (typeof list === 'string')
        forEachString(list, iterator, context)
    else
        forEachObject(list, iterator, context)
}

function forEachArray(array, iterator, context) {
    for (var i = 0, len = array.length; i < len; i++) {
        if (hasOwnProperty.call(array, i)) {
            iterator.call(context, array[i], i, array)
        }
    }
}

function forEachString(string, iterator, context) {
    for (var i = 0, len = string.length; i < len; i++) {
        // no such thing as a sparse string.
        iterator.call(context, string.charAt(i), i, string)
    }
}

function forEachObject(object, iterator, context) {
    for (var k in object) {
        if (hasOwnProperty.call(object, k)) {
            iterator.call(context, object[k], k, object)
        }
    }
}

},{"is-function":147}],
"147":[function(require,module,exports){
module.exports = isFunction

var toString = Object.prototype.toString

function isFunction (fn) {
  var string = toString.call(fn)
  return string === '[object Function]' ||
    (typeof fn === 'function' && string !== '[object RegExp]') ||
    (typeof window !== 'undefined' &&
     // IE8 and below
     (fn === window.setTimeout ||
      fn === window.alert ||
      fn === window.confirm ||
      fn === window.prompt))
};

},{}],
"148":[function(require,module,exports){

exports = module.exports = trim;

function trim(str){
  return str.replace(/^\s*|\s*$/g, '');
}

exports.left = function(str){
  return str.replace(/^\s*/, '');
};

exports.right = function(str){
  return str.replace(/\s*$/, '');
};

},{}],
"149":[function(require,module,exports){
var trim = require('trim')
  , forEach = require('for-each')
  , isArray = function(arg) {
      return Object.prototype.toString.call(arg) === '[object Array]';
    }

module.exports = function (headers) {
  if (!headers)
    return {}

  var result = {}

  forEach(
      trim(headers).split('\n')
    , function (row) {
        var index = row.indexOf(':')
          , key = trim(row.slice(0, index)).toLowerCase()
          , value = trim(row.slice(index + 1))

        if (typeof(result[key]) === 'undefined') {
          result[key] = value
        } else if (isArray(result[key])) {
          result[key].push(value)
        } else {
          result[key] = [ result[key], value ]
        }
      }
  )

  return result
}
},{"for-each":146,"trim":148}]},{},[1]);
