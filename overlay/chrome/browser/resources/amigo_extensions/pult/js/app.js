(function e(t,n,r){function s(o,u){if(!n[o]){if(!t[o]){var a=typeof require=="function"&&require;if(!u&&a)return a(o,!0);if(i)return i(o,!0);var f=new Error("Cannot find module '"+o+"'");throw f.code="MODULE_NOT_FOUND",f}var l=n[o]={exports:{}};t[o][0].call(l.exports,function(e){var n=t[o][1][e];return s(n?n:e)},l,l.exports,e,t,n,r)}return n[o].exports}var i=typeof require=="function"&&require;for(var o=0;o<r.length;o++)s(r[o]);return s})({"1":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$chrome", function($chrome) {
    return $chrome.runtime.getManifest().version;
}];
},{}],
"2":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return {
        ENTER: 13,
        ESCAPE: 27,
        LEFT_ARROW: 37,
        UP_ARROW: 38,
        RIGHT_ARROW: 39,
        DOWN_ARROW: 40
    };
};
},{}],
"3":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$provide", function($provide) {
    $provide.decorator('$window', ["$delegate", function($delegate) {
        var KEY = 'isTestPromo';

        Object.defineProperty($delegate, 'testPromo', {
            enumerable: false,
            set: function(value) {
                this.localStorage.setItem(KEY, !!value);
            },
            get: function() {
                return JSON.parse(this.localStorage.getItem(KEY) || 'false');
            }
        });

        return $delegate;
    }]);
}];
},{}],
"4":[function(require,module,exports){
"use strict";

/*@ngInject*/
AddTileButton.$inject = ["$scope", "metricService", "boardsService", "ngDialog", "selectionManager"];
function AddTileButton($scope, metricService, boardsService, ngDialog, selectionManager) {
    this.modalDialog = null;

    this.noFreeTiles = () => {
        return boardsService.boardsList.hasNoPlaceToAdd;
    };

    this.add = () => {
        $scope.$emit('element:action');

        this.modalDialog = ngDialog.open({
            template: '<add-tile-modal></add-tile-modal>',
            plain: true,
            className: 'add-tile',
            appendTo: 'body'
        });

        this.modalDialog.closePromise.then(data => {
            const value = data.value;

            if (Array.isArray(value)) {

                const isAdded = boardsService.addMultipleTiles(value);
                boardsService.sync();

                if (isAdded) {
                    $scope.$emit('hints:newTile');
                }
            }

            this.modalDialog = null;
        }).finally(() => {
            selectionManager.clear();
        });

        metricService.send('add_tile_click', [ ]);
    };
}

module.exports = {
    template: `
        <button class="add-button" ng-click="vm.add()" ng-hide="vm.noFreeTiles()">
            <img draggable="false" class="plus-icon" src="/img/plus.png">
        </button>
    `,
    bindings: {

    },
    controller: AddTileButton,
    controllerAs: 'vm'
};
},{}],
"5":[function(require,module,exports){
"use strict";

/*@ngInject*/
AddTileModal.$inject = ["$scope", "$q", "$sce", "$timeout", "tileFactory", "boardsService", "showcaseService", "tabService", "recentSitesService", "widgetService", "searchService", "metricService", "selectionManager"];
function AddTileModal($scope, $q, $sce, $timeout, tileFactory, boardsService, showcaseService, tabService,
                      recentSitesService, widgetService, searchService, metricService, selectionManager) {
    const vm = this;
    const LOAD_TIMEOUT = 350;
    const SHOWCASE_LOAD_TIMEOUT = 250;

    const mapper = (source) => {
        return tileFactory.create(source);
    };

    const addWidgetsLazy = (widgets, rowsBefore) => {
        $timeout(() => {
            vm.widgets = widgets;
        }, rowsBefore * LOAD_TIMEOUT);
    };

    const addShowcaseLazy = (showcase, rowsBefore) => {
        showcase.forEach((row, index) => {
            $timeout(() => {
                vm.showcase.push(row);
            }, rowsBefore * LOAD_TIMEOUT + index * SHOWCASE_LOAD_TIMEOUT);
        });
    };

    const showEmptyResultsMessage = () => {
        vm.error = true;
        vm.errorMessage = $sce.trustAsHtml('Ничего не найдено');
    };

    const showAlreadyAddedMessage = () => {
        vm.error = true;
        vm.errorMessage = $sce.trustAsHtml('Сайт уже добавлен на Пульт');
    };

    const clearErrorMessage = () => {
        vm.error = false;
        vm.errorMessage = null;
    };

    vm.search = (url, valid) => {
        const term = url.trim().toLowerCase();

        vm.searchMode = (term !== '');

        if (term.length < 2) {
            vm.searchResults = [];
            clearErrorMessage();
            return;
        }

        if (vm.searchMode) {
            searchService.search(url).then(results => {
                if (results.length === 0) {
                    vm.searchResults = [];
                    showEmptyResultsMessage();
                    return;
                }

                vm.searchResults = boardsService.filterSites(results).slice(0, 24);

                if (vm.searchResults.length < 1) {
                    showAlreadyAddedMessage();
                } else {
                    clearErrorMessage();
                }
            });
        }
    };

    vm.tabChanged = (index) => {
        vm.selectedTab = index;
    };

    vm.selectedTileCount = () => {
        return selectionManager.itemsCount;
    };

    vm.hideConfirmBlock = () => {
        vm.confirmBlockHidden = true;
    };

    vm.cancelTilesAdd = () => {
        selectionManager.clear();
    };

    vm.closeWindow = () => {
        vm.closeThisDialog(selectionManager.items.map(item => item.tile));
    };

    vm.$onInit = () => {
        vm.confirmBlockHidden = false;
        vm.showTabMenu = false;

        vm.lastSelectedTab = 0;
        vm.selectedTab = 0;

        vm.recentSites = [];
        vm.currentTabs = [];
        vm.widgets = [];

        vm.showcase = [];

        vm.tabs = [];
        vm.searchMode = false;
        vm.searchResults = [];

        vm.error = false;
        vm.errorMessage = null;

        // ngDialog parameters
        vm.closeThisDialog = $scope.$parent.closeThisDialog;
        vm.dialogId = $scope.$parent.ngDialogId;

        $q.all([
            tabService.getOpenTabs(),
            showcaseService.getShowcases('add'),
            recentSitesService.getRecentSites(),
            widgetService.getWidgets()
            // restore last opened tab menu item
        ]).then(results => {
            return {
                currentTabs: boardsService.filterSites(results[0].map(mapper)),
                recentSites: boardsService.filterSites(results[2].map(mapper)),
                widgets: boardsService.filterSites(results[3].map(mapper)),
                showcase: results[1].map(row => {
                    row.filteredItems = boardsService.filterSites(row.tiles);
                    return row;
                })
            };
        }).then(results => {
            vm.currentTabs = results.currentTabs;
            vm.recentSites = results.recentSites;

            vm.tabs = [];

            const hasRecentSites = vm.recentSites.length > 0;
            const hasCurrentTabs = vm.currentTabs.length > 0;
            const hasWidgets = results.widgets.length > 0;

            if (hasRecentSites) {
                vm.tabs.push({ label: 'Недавно просмотренные сайты', hasCounter: false });
            }

            if (hasCurrentTabs) {
                vm.tabs.push({ label: 'Мои открытые вкладки', hasCounter: true, counterValue: vm.currentTabs.length });
            }

            vm.selectedTab = hasRecentSites ? 0 : (hasCurrentTabs ? 1 : 0);

            vm.showTabMenu = hasCurrentTabs || hasRecentSites;

            let rowsBefore = 0;

            if (hasRecentSites || hasCurrentTabs) {
                rowsBefore++;
            }

            addWidgetsLazy(results.widgets, rowsBefore);

            if (hasWidgets) {
                rowsBefore++;
            }

            addShowcaseLazy(results.showcase, rowsBefore);
        }).then(() => {
            $scope.$emit('hints:popUp');
        });
    };
}

module.exports = {
    template: `
        <dialog-wrapper dialog-id="vm.dialogId">
            <div class="dialog-content search" ng-click="vm.handleDialogClick($event)" tabindex="-1">

                <span class="dialog-title">Добавьте сайт</span>

                <url-input
                    value="{{vm.selectedTitle}}"
                    placeholder="Адрес или название сайта"
                    on-change="vm.search(url, valid)">
                </url-input>

                <div ng-show="vm.searchMode">
                    <grid-list
                        tiles="vm.searchResults"
                        category="Результаты поиска"
                    ></grid-list>

                    <label ng-if="vm.error" class="dialog-error" ng-bind-html="vm.errorMessage"></label>
                </div>

                <div ng-hide="vm.searchMode">
                    <div ng-show="vm.showTabMenu">
                        <tab-bar
                            tabs="vm.tabs"
                            default-tab="0"
                            on-change="vm.tabChanged(index)"
                        ></tab-bar>

                        <div class="row">
                            <paginated-list
                                ng-show="vm.selectedTab == 0"
                                tiles="vm.recentSites"
                                category="Недавние сайты"
                            ></paginated-list>

                            <paginated-list
                                ng-show="vm.selectedTab == 1"
                                tiles="vm.currentTabs"
                                category="Текущие вкладки"
                            ></paginated-list>
                        </div>
                    </div>

                    <div class="row">
                        <showcase-row
                            title="Приложения"
                            tile-size="medium"
                            tiles="vm.widgets"
                            category="Приложения"
                        >
                        </showcase-row>
                    </div>

                    <div class="row repeat-row" ng-repeat="row in vm.showcase">
                        <showcase-row
                            title="{{::row.title}}"
                            tile-size="{{::row.tileSize}}"
                            tiles="row.filteredItems"
                            category="{{::row.title}}"
                        >
                        </showcase-row>
                    </div>
                </div>

                <selected-tiles-panel
                    ng-show="vm.selectedTileCount() &gt; 0"
                    tiles-count="vm.selectedTileCount()"
                    on-confirm="vm.closeWindow()"
                    on-cancel="vm.cancelTilesAdd()"
                >
                </selected-tiles-panel>
            </div>
        </dialog-wrapper>
    `,
    bindings: {},
    controller: AddTileModal,
    controllerAs: 'vm'
};
},{}],
"6":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["urlUtils", function(urlUtils) {

    /*@ngInject*/
    UrlInput.$inject = ["$scope"];
    function UrlInput($scope) {

        const isValid = () => {
            return this.url.trim() !== '' && urlUtils.isValidUrl(this.url);
        };

        const resetValidation = () => {
            if (!this.valid) {
                this.valid = true;
            }
        };

        this.url = '';
        this.valid = true;
        this.focused = false;

        this.click = $event => {
            $event.stopPropagation();
            $scope.$emit('element:action');
        };

        this.validateUrl = () => {
            this.valid = isValid();
        };

        this.changeHandler = () => {
            $scope.$emit('element:action');
            resetValidation();
            this.onChange({
                url: this.url,
                valid: isValid()
            });
        };

        this.submitHandler = event => {
            event.preventDefault();

            $scope.$emit('element:action');

            /*
            // TODO Submit handler is not required anymore
            if (!this.onSubmit) {
                return;
            }
            
            this.onSubmit({
                url: this.url,
                valid: isValid(),
                event
            }).catch(() => {
                this.valid = false;
            });
            */
        };

        const unwatch = $scope.$watch(() => this.value, newVal => {
            this.url = newVal || '';
            this.valid = true;
        });

        $scope.$on('$destroy', () => {
            unwatch();
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <form class="add-site-form search-form" ng-submit="urlInput.submitHandler($event)"
                  ng-class="{ invalid: !urlInput.valid, focused: urlInput.focused }">
                <input class="add-site-input search-input"
                       type="search"
                       tabindex="-1"
                       focus-id="search"
                       placeholder="{{::urlInput.placeholder}}"
                       ng-model="urlInput.url"
                       ng-change="urlInput.changeHandler()"
                       ng-click="urlInput.click($event)"
                       ng-model-options="{ updateOn: 'default blur customPaste', debounce: { customPaste: 0, blur: 0, default: 200 } }"
                       custom-paste
                       custom-autofocus
                       ng-focus="urlInput.focused = true"
                       ng-blur="urlInput.focused = false">
            </form>
        `,
        scope: {
            value: '@',
            placeholder: '@',
            onChange: '&'
            //,onSubmit: '&'
        },
        controller: UrlInput,
        controllerAs: 'urlInput',
        bindToController: true
    };
}];
},{}],
"7":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    BoardSwitcher.$inject = ["$scope", "$rootScope", "boardsService", "boardsSettingsService"];
    function BoardSwitcher($scope, $rootScope, boardsService, boardsSettingsService) {

        const refresh = () => {
            const boardsList = boardsService.boardsList;

            this.boardDots = new Array(boardsList.boardsCount);
            this.activeBoardIndex = boardsSettingsService.activeBoardIndex;
        };

        const off = $rootScope.$on('grid:loaded', refresh);
        const offBoards = $rootScope.$on('boards:update', refresh);

        $scope.$on('$destroy', () => {
            off();
            offBoards();
        });

        this.choose = index => {
            if (index !== this.activeBoardIndex) {
                boardsService.choose(index, true);
            }
        };

        this.next = () => {
            boardsService.chooseNext();
        };

        this.prev = () => {
            boardsService.choosePrev();
        };

        this.handleBoardSwitcherClick = () => {
            $scope.$emit('element:action');
        };

        this.moreThanOneBoard = () => {
            return this.boardDots.length > 1;
        };

        refresh();
    }

    return {
        restrict: 'E',
        template: `
            <div class="board-switcher" ng-if="boardSwitcher.moreThanOneBoard()" ng-click="boardSwitcher.handleBoardSwitcherClick()">

                <div class="board-switch-container">
                    <div class="board-switch-zone left" ng-click="boardSwitcher.prev()"></div>
                </div>
                <ul class="dots-container">
                  <li class="board-dot"
                       ng-repeat="dot in boardSwitcher.boardDots track by $index"
                       ng-class="{active: $index === boardSwitcher.activeBoardIndex}"
                       ng-click="boardSwitcher.choose($index)">
                      <div class="board-dot-image "></div>
                  </li>
                </ul>
                <div class="board-switch-container">
                    <div class="board-switch-zone right" ng-click="boardSwitcher.next()"></div>
                </div>
            </div>
        `,
        scope: { },
        controller: BoardSwitcher,
        controllerAs: 'boardSwitcher',
        bindToController: true
    };
};


},{}],
"8":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$window", "$timeout", "tileLayoutConfig", "boardsService", "boardsSettingsService", function($rootScope, $window, $timeout, tileLayoutConfig, boardsService, boardsSettingsService) {
    return {
        restrict: 'A',
        link: (scope, element) => {

            const PADDING = 10;
            const GAP = 10;
            const ANIMATION_DURATION = 400;
            let page = 0;

            const preventMouseEventsDuringAnimation = () => {
                element.addClass('no-mouse-events');

                $timeout(() => {
                    element.removeClass('no-mouse-events');
                }, ANIMATION_DURATION);
            };

            const shift = noAnimation => {
                const config = tileLayoutConfig.getConfig();
                const leftShift = 4 * config.large.width + 3 * PADDING + GAP;

                page = boardsSettingsService.activeBoardIndex;

                if (noAnimation) {
                    element.addClass('no-animation');
                    element.css({ left: -leftShift*page+ 'px' });

                    //HACK explanation here http://stackoverflow.com/questions/11131875/what-is-the-cleanest-way-to-disable-css-transition-effects-temporarily
                    element[0].offsetHeight; // jshint ignore:line

                    element.removeClass('no-animation');
                    return;
                }

                preventMouseEventsDuringAnimation();
                element.css({ left: -leftShift*page+ 'px' });
            };

            const shiftLater = noAnimation => {
                $window.requestAnimationFrame(() => {
                    shift(noAnimation);
                });
            };

            $rootScope.$on('boards:update', (event, noAnimation) => shiftLater(noAnimation));
            $rootScope.$on('grid:loaded', (event, noAnimation) => shiftLater(noAnimation));
            scope.$on('resize', () => shiftLater(true));
        }
    };
}];
},{}],
"9":[function(require,module,exports){
"use strict";

const tileType = require('../../../common/models/tile-type');
const extensionIds = require('./../../../common/constants/extension-ids');

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    Grid.$inject = ["$scope", "$rootScope", "linkHandler", "metricService", "extensionService", "boardsService", "themesService", "ngDialog", "boardsSettingsService"];
    function Grid($scope, $rootScope, linkHandler, metricService, extensionService,
                  boardsService, themesService, ngDialog, boardsSettingsService) {
        const sendTileClickedMetric = url => {
            return metricService.send('tile_clicked', [ url, boardsSettingsService.activeBoardIndex ]);
        };

        const openSite = (tile, data) => {
            sendTileClickedMetric(tile.url).finally(() => {
                linkHandler.handleAction('expand-and-open', tile.url, data);
            });
        };

        const openMusic = tile => {
            if (tile.isApp) {
                return sendTileClickedMetric('music_app').then(() => {
                    return extensionService.launchApp(extensionIds.MUSIC_APP);
                });
            }

            return sendTileClickedMetric('music_ext').then(() => {
                return extensionService.launchTabExtension('chrome://sticky');
            });
        };

        const openShowcase = data => {
            return sendTileClickedMetric('games_widget').then(() => {
                let showcaseDialog = ngDialog.open({
                    template: data.template,
                    plain: true,
                    className: data.className,
                    appendTo: 'body'
                });

                showcaseDialog.closePromise.then(data => {
                    showcaseDialog = null;
                });
            });
        };

        this.getBoards = () => {
            const boardsList = boardsService.boardsList;

            this.boards = boardsList.visibleBoards;
            this.activeBoard = boardsList.activeBoard;
        };

        this.boards = [];

        this.choose = (tile, data) => {
            $scope.$emit('element:action');
            if (tile.type === tileType.MUSIC) {
                return openMusic(tile);
            }

            if (tile.type === tileType.SHOWCASE) {
                return openShowcase(data);
            }

            return openSite(tile, data);
        };

        this.remove = tile => {
            boardsService.removeTile(tile);
            boardsService.sync().then(() => {
                return metricService.send('tile_removed', [ tile.url, boardsSettingsService.activeBoardIndex ]);
            });
        };

        this.refresh = first => {
            boardsService.load().finally(() => {
                this.getBoards();
                $scope.$emit('grid:loaded', first === true);
            }).catch(err => {
                void 0;
            }).finally(() => {
                if (first === true) {
                    const activeBoard = this.activeBoard;
                    let tilesCount = 0;
                    let tilesList = [];
                    if (activeBoard && activeBoard.tiles) {
                        tilesCount = activeBoard.tiles.length;
                        tilesList = activeBoard.tiles.map(tile => tile.url || tile.title);
                    }

                    metricService.send('open', [
                        tilesCount,
                        boardsService.boardsList.boardsCount,
                        themesService.activeThemeName,
                        tilesList,
                        boardsService.boardsList.allTilesCount,
                        boardsSettingsService.currentMode
                    ]);
                }
            });
        };

        this.boardSwitch = () => {
            this.getBoards();
        };

        this.isEmpty = () => {
            return boardsService.boardsList.isEmpty;
        };

        $rootScope.$on('boards:update', () => { this.getBoards(); });
        $scope.$on('background:tiles-changed', () => { this.refresh(); });

        this.refresh(true);
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="grid">
                <div ng-show="!grid.isEmpty()" class="boards-outer-wrapper">
                    <div class="boards-inner-wrapper">
                        <div class="boards-list" boards-list>
                            <div class="board-container" ng-repeat="board in grid.boards track by $index">
                                <ul class="board-tiles"
                                    tile-layout
                                    ng-show="board === grid.activeBoard"
                                    ng-if="board !== undefined"
                                    ng-class="{active: board === grid.activeBoard}">
                                    <tile-component
                                        class="tile-item ripple-container"
                                        ng-repeat="tile in board.displayedTiles"
                                        ng-class="{'draggable-item': tile.dragOptions.hidden, 'draggable-fix': tile.dragOptions.sizeFix, elastic: tile.type !== 'blank'}"
                                        tile="tile"
                                        data-highlight="{{tile.id}}"
                                        draggable-tile="{{tile.type !== 'blank'}}"
                                        droppable-tile="{{tile.type !== 'blank'}}"
                                        choose="grid.choose(tile, data)"
                                        remove="grid.remove(tile)"
                                        no-controls="false">
                                    </tile-component>
                                </ul>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `,
        scope: { },
        controller: Grid,
        controllerAs: 'grid',
        bindToController: true
    };

};
},{"../../../common/models/tile-type":248,"./../../../common/constants/extension-ids":225}],
"10":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    SwitchZone.$inject = ["boardsService", "switchZoneService"];
    function SwitchZone(boardsService, switchZoneService) {
        this.switchPrev = () => {
            boardsService.choosePrev();
        };

        this.switchNext = () => {
            boardsService.chooseNext();
        };

        this.isEnabled = () => {
            return switchZoneService.enabled && boardsService.boardsList.boardsCount > 1;
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="switch-zone-wrapper">
                <div class="switch-zone-container" ng-if="switchZone.isEnabled()">
                    <div class="switch-zone-clickable left" ng-click="switchZone.switchPrev()">
                        <div class="switch-zone">
                            <svg class="switch-figure" viewBox="0 0 100 1000" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient class="switch-gradient" id="leftGradient">
                                        <stop offset="0%"  stop-color="black" stop-opacity="1"/>
                                        <stop class="mutable-edge" offset="100%" stop-color="black" stop-opacity=".3"/>
                                    </linearGradient>
                                </defs>
                                <path fill="url(#leftGradient)"
                                      d="M 0, 0, h 0, C 0, 290, 100, 350, 100, 500 C 100, 650, 0, 710, 0, 1000, h 0, v -1000">
                                </path>
                            </svg>
                            <div class="arrow switch-arrow"></div>
                        </div>
                    </div>
                    <div class="switch-zone-clickable right" ng-click="switchZone.switchNext()">
                        <div class="switch-zone">
                            <svg class="switch-figure" viewBox="0 0 100 1000" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient class="switch-gradient" id="rightGradient">
                                        <stop class="mutable-edge" offset="0%"  stop-color="black" stop-opacity=".3"/>
                                        <stop offset="100%" stop-color="black" stop-opacity="1"/>
                                    </linearGradient>
                                </defs>
                                <path fill="url(#rightGradient)"
                                      d="M 100, 0, h 0, C 100, 290, 0, 350, 0, 500 C 0, 650, 100, 710, 100, 1000, h 0, v -1000">
                                </path>
                            </svg>
                            <div class="arrow switch-arrow"></div>
                        </div>
                    </div>
                </div>
            </div>
        `,
        scope: { },
        controller: SwitchZone,
        controllerAs: 'switchZone',
        bindToController: true
    };

};
},{}],
"11":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$timeout", "$rootScope", "tileLayoutService", "dragService", function($window, $timeout, $rootScope, tileLayoutService, dragService) {
    return {
        restrict: 'A',
        link: (scope, element, attrs) => {
            const el = element[0];

            const applyStyles = () => {
                const children = el.children;
                const numChildren = children.length;

                if (numChildren === 0) {
                    return;
                }

                angular.forEach(children, (child, index) => {
                    const options = tileLayoutService.getOptions(index, numChildren);

                    if (options) {
                        angular.element(child)
                            .removeClass('large small medium')
                            .addClass(options.cls)
                            .css({
                                width: options.size.width + 'px',
                                height: options.size.height + 'px',
                                top: options.position.row + 'px',
                                left: options.position.col + 'px'
                            });
                    }
                });

                scope.$emit('tiles:rendered');
            };

            const applyStylesLater = () => {
                $window.requestAnimationFrame(applyStyles, el);
            };

            const applyStylesAfterDragging = () => {
                $timeout(applyStyles, 1000/60); //TODO - requestAnimationFrame bug in Chrome >40
            };

            const resizeHandler = () => {
                applyStylesLater();
            };

            const getParent = () => {
                return element.parent()[0];
            };

            const dragOverHandler = event => {
                event.preventDefault();
                event.dataTransfer.dropEffect = dragService.dragging ? 'move' : 'none';
            };

            const unwatchCollection = scope.$watch(() => element.children().length, applyStylesLater);

            const offGridLoaded = $rootScope.$on('grid:loaded', applyStylesLater);
            const offBoardsUpdate = $rootScope.$on('boards:update', applyStylesLater);
            const offTileMoved = $rootScope.$on('boards:tile-moved', applyStylesAfterDragging);

            element.on('dragover', dragOverHandler);

            scope.$on('$destroy', () => {
                unwatchCollection();
                offGridLoaded();
                offBoardsUpdate();
                offTileMoved();
                $window.removeResizeListener(getParent(), resizeHandler);
                element.off('dragover', dragOverHandler);
            });

            $window.addResizeListener(getParent(), resizeHandler);

            applyStylesLater();
        }
    };
}];
},{}],
"12":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$window", "$pageVisibility", "$animate", "boardsService", "dragService", "overlayService", "themesService", "keyCodes", "ngDialog", function($rootScope, $window, $pageVisibility, $animate, boardsService,
                                        dragService, overlayService, themesService, keyCodes, ngDialog) {
    return {
        restrict: 'A',
        link: (scope, element) => {

            const el = element[0];

            const clickHandler = () => {
                if (element.hasClass('ngdialog-open')) { // don't count click in modals as body click
                    $rootScope.$broadcast('modal:click');
                    return;
                }
                $rootScope.$broadcast('body:click');
            };

            const focusHandler = () => {
                $rootScope.$broadcast('body:focus');
            };

            const notifyAboutResizing = () => {
                $rootScope.$broadcast('resize');
            };

            const keyUpHandler = event => {
                let onBody = true;

                if (event.target !== el || overlayService.visible || themesService.panelOpened) {
                    onBody = false;
                }

                switch (event.which) {
                    case keyCodes.LEFT_ARROW:
                        if (onBody) {
                            boardsService.choosePrev();
                        }
                        $rootScope.$broadcast('body:left-arrow');
                        break;
                    case keyCodes.RIGHT_ARROW:
                        if (onBody) {
                            boardsService.chooseNext();
                        }
                        $rootScope.$broadcast('body:right-arrow');
                        break;
                }

                scope.$apply();
            };

            const dragOverHandler = event => {
                if (dragService.dragging) {
                    event.preventDefault();
                    dragService.dragX = event.clientX;
                }
            };

            const handleTileDrop = () => {
                dragService.off();
                boardsService.removeDraggingOptions();
                boardsService.sync();
            };

            const dropHandler = () => {
                if (dragService.dragging) {

                    switch (dragService.dragType) {
                        case 'tile':
                            handleTileDrop();
                            break;
                        default:
                            handleTileDrop();
                    }

                    scope.$apply();
                }
            };

            const dragLeaveHandler = event => {
                if (dragService.dragging && event.pageX === 0 && event.pageY === 0) {
                    dropHandler();
                }
            };

            $window.addEventListener('resize', notifyAboutResizing);

            $rootScope.$on('ngDialog.closing', () => {
                const dialogs = ngDialog.getOpenDialogs();

                /*
                 * if it's last dialog remove 'ngdialog-open' class
                 * during closing for proper animation
                  */
                if (dialogs.length <= 1) {
                    element.removeClass('ngdialog-open');
                }
            });

            $pageVisibility.$on('pageFocused', function(){
                $animate.enabled(true);
            });

            $pageVisibility.$on('pageBlurred', function(){
                $animate.enabled(false); //FIXME - hack for https://jira.mail.ru/browse/AMIGO-5595 , should be removed after updating to angular 1.5
            });

            element
                .on('click', clickHandler)
                .on('focus', focusHandler)
                .on('keyup', keyUpHandler)
                .on('dragend', dropHandler)
                .on('dragover', dragOverHandler)
                .on('dragleave', dragLeaveHandler)
                .on('drop', dropHandler);

        }
    };
}];
},{}],
"13":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$q", function($rootScope, $q) {
    return {
        restrict: 'A',
        priority: 999,
        link: (scope, element) => {
            element[0].style.opacity = 0;

            const createListenerPromise = () => {
                return event => {
                    return $q(resolve => {
                        $rootScope.$on(event, resolve);
                    });
                };
            };

            $q.all([
                createListenerPromise()('grid:loaded'),
                createListenerPromise()('themes:loaded')
            ]).then(() => {
                element[0].style.opacity = 1.0;
                $rootScope.$emit('page:loaded');
            });
        }
    };
}];
},{}],
"14":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$timeout", "boardsService", "overlayService", "themesService", function($rootScope, $timeout, boardsService, overlayService, themesService) {
    return {
        restrict: 'A',
        link: () => {

            const SHOW_HINT_TIMEOUT = 2000;

            const checkIfHintNeeded = () => {
                $timeout(() => {
                    if (!overlayService.visible ) {
                        $rootScope.$emit('hints:canDragTile');
                        $rootScope.$emit('hints:moreThemes');

                        if (!boardsService.boardsList.hasNoPlaceToAdd) {
                            $rootScope.$emit('hints:addTile');
                        }
                    }
                }, SHOW_HINT_TIMEOUT);
            };

            checkIfHintNeeded();

        }
    };
}];
},{}],
"15":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    PageTheme.$inject = ["$scope", "$element", "themesService", "dragService", "boardsService", "themesImagesLoadService", "$animate", "$q"];
    function PageTheme($scope, $element, themesService, dragService, boardsService, themesImagesLoadService, $animate, $q) {
        const classes = {
            dark: 'dark',
            light: 'light',
            own: 'own'
        };

        let first = true;

        function getBackgroundImageString(url) {
            return `url(${url})`;
        }

        function hasTheme() {
            return themesService.activeTheme !== undefined;
        }

        function removeAllThemesClasses() {
            Object.keys(classes).forEach(colorClass => {
                $element.removeClass(classes[colorClass]);
            });
        }

        function setStylesIfHasTheme(bg, bgContainer) {
            const activeTheme = themesService.activeTheme;
            const activeThemeLocalImage = themesService.activeThemeLocalImage;

            //set color scheme on body
            $element.addClass(classes[activeTheme.colorScheme]);

            if (activeTheme.noImage) {
                bgContainer.css({
                    backgroundImage: 'none'
                });
                bg.css({
                    backgroundColor: activeTheme.bgColor,
                    backgroundImage: 'none'
                });
                return;
            }

            if (activeTheme.own) {
                $element.addClass('own');
            }

            const fullImage = getBackgroundImageString(activeTheme.fullImage);
            const localImage = activeThemeLocalImage ? `${getBackgroundImageString(activeThemeLocalImage)}, ` : '';
            const previewImage = getBackgroundImageString(activeTheme.previewImage);
            const transitionStr = 'background-image .1s ease, -webkit-filter .4s .2s ease, filter .4s .2s ease';
            const loadedTransitionStr = 'background-image .25s ease';

            //set preview on background container to make blurring works right (no white edges)
            bgContainer.css({
                backgroundImage: previewImage
            });

            if (!localImage) {
                // if no local image yet, set preview as background
                bg.css({
                    backgroundColor: '',
                    backgroundImage: previewImage,
                    transition: 'none',
                    WebkitFilter: 'blur(20px)',
                    filter: 'blur(20px)'
                });

                // and start to load full image
                themesImagesLoadService.loadActiveThemeImage().then(dataUrl => {
                    // when loaded set full image as background
                    bg.css({
                        backgroundColor: '',
                        backgroundImage: getBackgroundImageString(dataUrl),
                        transition: transitionStr,
                        WebkitFilter: 'blur(0)',
                        filter: 'blur(0)'
                    });
                });
            } else {
                themesImagesLoadService.stopLoading();

                // if local image exists, set it as background
                bg.css({
                    backgroundColor: '',
                    backgroundImage: localImage + fullImage,
                    transition: loadedTransitionStr
                });
            }
        }

        function setStylesIfNoTheme(bg, bgContainer) {
            // if no theme clear background and container
            bgContainer.css({
                backgroundImage: 'none'
            });
            bg.css({
                backgroundColor: '',
                backgroundImage: 'none'
            });
        }

        function animateChangingThemes(bgContainer, oldBgContainer) {
            return $q.all([
                // hide old page background
                $animate.animate(oldBgContainer, { opacity: 1 }, { opacity: 0 }),
                // show new page background
                $animate.animate(bgContainer, { opacity: 0 }, { opacity: 1 })
            ]);
        }

        function setTheme() {
            removeAllThemesClasses();

            let oldThemeBackgroundContainer;
            let themeBackground;
            let themeBackgroundContainer;

            if (!first) {
                // if not first create new page-backround to animate it's change
                let body = angular.element(document.body);
                oldThemeBackgroundContainer = angular.element(document.querySelector('.page-background-container'));
                themeBackground = angular.element('<div class="page-background">');
                themeBackgroundContainer = angular.element('<div class="page-background-container"></div>');

                // hide new backround for now, it will be showed with animation
                themeBackgroundContainer.css({ opacity: 0 });
                themeBackgroundContainer.append(themeBackground);
                body.append(themeBackgroundContainer);
            } else {
                // if first just use old page-background element
                themeBackground = angular.element(document.querySelector('.page-background'));
                themeBackgroundContainer = angular.element(document.querySelector('.page-background-container'));
            }

            if (hasTheme()) {
                setStylesIfHasTheme(themeBackground, themeBackgroundContainer);
            } else {
                setStylesIfNoTheme(themeBackground, themeBackgroundContainer);
            }

            if (!first) {
                animateChangingThemes(themeBackgroundContainer, oldThemeBackgroundContainer)
                    .then(() => {
                        oldThemeBackgroundContainer.remove();
                    });
            }
        }

        this.isDragging = () => {
            return dragService.dragging;
        };

        this.isSimpleMode = () => {
            return boardsService.boardsList.isEmpty;
        };

        this.loadingTheme = () => {
            return themesImagesLoadService.isLoading();
        };

        $scope.$on('theme:changed', () => {
            setTheme();

            if (first) {
                first = false;
            }
        });
    }

    return {
        restrict: 'A',
        controller: PageTheme,
        controllerAs: 'pageTheme'
    };
};
},{}],
"16":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    DragZoneContainer.$inject = ["$rootScope", "boardsService", "dragService", "objectUtils"];
    function DragZoneContainer($rootScope, boardsService, dragService, objectUtils) {

        const updateDragZones = () => {
            const boardsList = boardsService.boardsList;

            this.leftZoneAvailable = boardsList.hasFreeSpaceOnTheLeft();
            this.rightZoneAvailable = boardsList.hasFreeSpaceOnTheRight();
        };

        const move = (condition, direction) => {
            if (condition) {
                const oldTileInfo = dragService.dragData;
                const newTileInfo = boardsService.moveTileToBoardWithFreeSpace(oldTileInfo.tileIndex, oldTileInfo.boardIndex, direction);

                if (objectUtils.isObject(newTileInfo)) {
                    boardsService.choose(newTileInfo.newBoardIndex);
                    dragService.setDragData({
                        tileIndex: newTileInfo.newTileIndex,
                        boardIndex: newTileInfo.newBoardIndex
                    });
                }
            }
        };

        this.movePrev = () => {
            const condition = boardsService.boardsList.boardsCount > 1 && this.leftZoneAvailable && dragService.dragging;
            move(condition, 'prev');
        };

        this.moveNext = () => {
            const condition = this.rightZoneAvailable && dragService.dragging;
            move(condition, 'next');
        };

        $rootScope.$on('boards:update', updateDragZones);
        $rootScope.$on('grid:loaded', updateDragZones);
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="drag-zone-wrapper">
                <div class="drag-zone-container">
                    <drag-zone class="left"
                               on-drag-enter="vm.movePrev()"
                               ng-class="{available: vm.leftZoneAvailable}"></drag-zone>
                    <drag-zone class="right"
                               on-drag-enter="vm.moveNext()"
                               ng-class="{available: vm.rightZoneAvailable}"></drag-zone>
                </div>
            </div>
        `,
        scope: { },
        controller: DragZoneContainer,
        controllerAs: 'vm',
        bindToController: true
    };

};
},{}],
"17":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/  function() {

    /*@ngInject*/
    DragZone.$inject = ["$scope", "$interval", "$element"];
    function DragZone($scope, $interval, $element) {
        let dragInterval;
        const switchInterval = 1000;

        const dragEnterHandler = event => {
            event.preventDefault();
            event.stopPropagation();
            $element.addClass('dragged-in');
            $scope.$emit('element:action');
            this.onDragEnter();
            dragInterval = $interval(() => {
                this.onDragEnter();
            }, switchInterval);
        };

        const dragLeaveHandler = event => {
            $element.removeClass('dragged-in');
            $interval.cancel(dragInterval);
        };

        const dragOverHandler = event => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
        };

        $element
            .on('dragenter', dragEnterHandler)
            .on('dragleave', dragLeaveHandler)
            .on('dragover', dragOverHandler)
            .on('drop', dragLeaveHandler);

        $scope.$on('$destroy', event => {
            $element
                .off('dragenter', dragEnterHandler)
                .off('dragleave', dragLeaveHandler)
                .off('dragover', dragOverHandler)
                .off('drop', dragLeaveHandler);

            $interval.cancel(dragInterval);
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="drag-zone">
                <svg class="drag-slider" viewBox="0 0 150 1000" preserveAspectRatio="none"></svg>
                <img src="/img/boards-icon.png" class="drag-arrow">
            </div>
        `,
        scope: {
            onDragEnter: '&'
        },
        controller: DragZone,
        controllerAs: 'dragZone',
        bindToController: true
    };
};
},{}],
"18":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/  ["$timeout", "boardsSettingsService", "dragService", function($timeout, boardsSettingsService, dragService) {

    return {
        restrict: 'A',
        link: (scope, element, attrs) => {

            const el = element[0];
            el.draggable = (attrs.draggableTile == 'true');

            const dragStartHandler = event => {
                dragService.on('tile');

                dragService.setDragData({
                    url: scope.tile.url,
                    initialTileIndex: scope.$index,
                    initialBoardIndex: boardsSettingsService.activeBoardIndex,
                    tileIndex: scope.$index,
                    boardIndex: boardsSettingsService.activeBoardIndex
                });

                scope.tile.dragOptions = {
                    hidden: true,
                    sizeFix: true
                };
                scope.$apply();

                event.dataTransfer.effectAllowed = 'all';
                event.dataTransfer.setDragImage(el, event.offsetX, event.offsetY);

                scope.$emit('element:action');
                scope.$emit('drag:start');
                scope.$emit('hints:draggingTile');
            };

            if (el.draggable) {
                element.on('dragstart', dragStartHandler);
            }

            scope.$on('$destroy', () => {
                element.off('dragstart', dragStartHandler);
            });
        }
    };
}];
},{}],
"19":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/  ["boardsService", "boardsSettingsService", "dragService", "tileLayoutService", function(boardsService, boardsSettingsService, dragService, tileLayoutService) {

    return {
        restrict: 'A',
        link: (scope, element, attrs) => {

            const getSlotIndexAt = event => {
                const container = element[0].parentNode;

                if (!container) {
                    return -1;
                }

                const rect = container.getBoundingClientRect();
                const x = event.clientX - rect.left - container.clientLeft;
                const y = event.clientY - rect.top - container.clientTop;
                const count = container.children.length;

                for (let i = 0; i < count; i++) {
                    const options = tileLayoutService.getOptions(i, count);

                    if (options &&
                        x >= options.position.col && x < options.position.col + options.size.width &&
                        y >= options.position.row && y < options.position.row + options.size.height) {
                        return i;
                    }
                }

                return -1;
            };

            const dragOverTile = event => {
                if (!dragService.dragging) {
                    event.dataTransfer.dropEffect = 'none';
                    return;
                }
                event.dataTransfer.dropEffect = 'move';

                // Tiles slide to their new places with a CSS transition, so the element under
                // the cursor right after a swap is often the tile that is moving away. Using it
                // as the target made tiles swap back and forth (only fast drags worked).
                // Determine the target from the static slot grid instead.
                const elIndex = getSlotIndexAt(event);

                if (elIndex === -1) {
                    return;
                }
                const boardIndex = boardsSettingsService.activeBoardIndex;
                const startPosition = dragService.dragData;

                const boardsList = boardsService.boardsList;

                if (!dragService.isDragOverEnabled || //if dragover disabled
                    (elIndex === startPosition.tileIndex && boardIndex === startPosition.boardIndex) || //if tile is over itself
                    !boardsList.activeBoard.tiles[elIndex]) { //if over tile, which is not exist on this board
                    return;
                }

                dragService.disableDragOver();

                if (Number.isInteger(startPosition.tileIndex) && Number.isInteger(startPosition.boardIndex) &&
                    !(startPosition.boardIndex !== boardIndex && boardsList.getBoard(boardIndex).isFull)) {
                    const moved = boardsService.moveTile(startPosition.tileIndex, elIndex, startPosition.boardIndex, boardIndex);

                    if (moved) {
                        dragService.setDragData({
                            tileIndex: elIndex,
                            boardIndex: boardIndex
                        });
                        scope.$emit('boards:tile-moved');
                    }
                }
            };

            const dropTile = event => {
                event.preventDefault();
            };

            const handlers = {
                tile: {
                    dragOver: dragOverTile,
                    drop: dropTile
                }
            };

            const dragOverHandler = event => {
                if (handlers[dragService.dragType]) {
                    handlers[dragService.dragType].dragOver(event);
                }
            };

            const dropHandler = event => {
                if (handlers[dragService.dragType]) {
                    handlers[dragService.dragType].drop(event);
                }
            };

            const el = element[0];
            el.droppable = (attrs.droppableTile == 'true');

            if (el.droppable) {
                element
                    .on('drop', dropHandler)
                    .on('dragover', dragOverHandler);
            }

            scope.$on('$destroy', () => {
                element
                    .off('drop', dropHandler)
                    .off('dragover', dragOverHandler);
            });
        }
    };
}];
},{}],
"20":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return {
        scope: {
            onDrop: "&"
        },
        link(scope, element, attrs) {
            element.bind('dragover', event => {
                event.preventDefault();
                event.stopPropagation();
            });

            element.bind('dragenter', event => {
                event.preventDefault();
                event.stopPropagation();

                element.addClass('dropzone-over');
            });

            element.bind('dragleave', event => {
                event.preventDefault();
                event.stopPropagation();

                element.removeClass('dropzone-over');
            });

            element.bind('drop', event => {
                event.preventDefault();
                event.stopPropagation();

                element.removeClass('dropzone-over');

                scope.$apply(() => {
                    const filesArr = Array.from(event.dataTransfer.files, file => new Blob([file], { type: file.type }));
                    void 0;
                    scope.onDrop({ data: filesArr });
                });
            });
        }
    };
};
},{}],
"21":[function(require,module,exports){
"use strict";

/*@ngInject*/
GamesShowcase.$inject = ["$scope", "$rootScope", "$timeout", "linkHandler", "showcaseService", "metricService"];
function GamesShowcase($scope, $rootScope, $timeout, linkHandler, showcaseService, metricService) {
    const vm = this;
    const LOAD_TIMEOUT = 250;

    const sendTileClickedMetric = url => {
        return metricService.send('game_tile_clicked', [ url ]);
    };

    const addShowcasesLazy = showcases => {
        showcases.forEach((row, index) => {
            $timeout(() => {
                vm.showcases.push(row);
            }, index * LOAD_TIMEOUT);
        });
    };

    vm.handleNavigation = (tile, data) => {
        $rootScope.$emit('element:action'); // TODO Refactor to remove duplicate code (copy/paste from <grid /> directive)
        sendTileClickedMetric(tile.url).finally(() => {
            linkHandler.handleAction('expand-and-open', tile.url, data);
        });
    };

    vm.$onInit = () => {
        vm.showcases = [];
        vm.recentGames = [];
        vm.dialogId = $scope.$parent.ngDialogId;

        showcaseService
            .getShowcases('games')
            .then(addShowcasesLazy);
    };
}

module.exports = {
    template: `
        <dialog-wrapper dialog-id="vm.dialogId">
            <div class="dialog-content search" tabindex="-1">
                <span class="dialog-title">Игры</span>

                <div class="row" ng-show="vm.recentGames.length &gt; 0">
                    <paginated-list tiles="vm.recentGames"></paginated-list>
                </div>

                <div class="row repeat-row" ng-repeat="row in vm.showcases">
                    <showcase-row
                        navigate="{{::true}}"
                        title="{{::row.title}}"
                        tile-size="{{::row.tileSize}}"
                        tiles="row.tiles"
                        on-navigate="vm.handleNavigation(tile, data)">
                    </showcase-row>
                </div>
            </div>
        </dialog-wrapper>
    `,
    bindings: {},
    controller: GamesShowcase,
    controllerAs: 'vm'
};
},{}],
"22":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    Hint.$inject = ["$scope", "$rootScope", "$timeout", "hintsService"];
    function Hint($scope, $rootScope, $timeout, hintsService) {
        void 0;

        const HINT_ACTION_TIMEOUT = 200;
        const HINT_RESIZE_TIMEOUT = 250;

        const timers = [];
        const offSwitchers = [];

        const eventCallback = type => {
            const timer = $timeout(() => {
                hintsService.handleAction(this.data, type);
            }, HINT_ACTION_TIMEOUT);

            timers.push(timer);
        };

        const subscribeOnEvents = () => {
            const events = this.data.events;

            Object.keys(events).forEach(eventType => {
                if (Array.isArray(events[eventType])) {
                    const offs = events[eventType].map(eventName => {
                        return $rootScope.$on('hints:' + eventName, () => {
                            eventCallback(eventType);
                        });
                    });

                    offSwitchers.concat(offs);
                    return;
                }

                const off = $rootScope.$on('hints:' + events[eventType], function () {
                    eventCallback(eventType);
                });
                offSwitchers.push(off);
            });

            const offResize = $scope.$on('resize', () => {
                if (this.data.visible) {
                    $timeout(() => {
                        this.data.getPositionFromConfig();
                    }, HINT_RESIZE_TIMEOUT);
                }
            });

            offSwitchers.push(offResize);
        };

        subscribeOnEvents();

        $scope.$on('$destroy', () => {
            timers.forEach(timer => {
                $timeout.cancel(timer);
            });
            offSwitchers.forEach(off => {
                off();
            });
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="guide hint-guide ng-hide {{::hint.data.className}}"
                 ng-style="{left: hint.data.position.left, top: hint.data.position.top}"
                 ng-show="hint.data.visible">

                <div class="guide-container">
                    <img class="guide-arrow">
                    <div class="bubble guide-bubble">
                        <div class="bubble-content">
                            <div class="bubble-normal-state">
                                <div class="bubble-icon" ng-if="hint.data.imgUrl">
                                    <img class="bubble-icon-image" ng-src="{{::hint.data.imgUrl}}">
                                    <div class="bubble-spacer"></div>
                                </div>
                                <label class="bubble-label" ng-bind-html="hint.data.description | safeHtml"></label>
                            </div>
                            <div class="bubble-hover-state">
                                <div class="bubble-action-button">
                                    <label class="bubble-label">спасибо,<br>все понятно</label>
                                </div>
                                <div class="bubble-spacer"></div>
                                <div class="bubble-close-button">
                                    <div class="bubble-close-overlay"></div>
                                    <i class="bubble-close-cross"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

            </div>
        `,
        scope: {
            data: '='
        },
        controller: Hint,
        controllerAs: 'hint',
        bindToController: true
    };

};
},{}],
"23":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    Hints.$inject = ["$scope", "$rootScope", "hintsService"];
    function Hints($scope, $rootScope, hintsService) {
        this.hints = [ ];

        hintsService.load().then(hints => {
            this.hints = hints || [ ];
        });

        const offBodyClick = $scope.$on('body:click', () => {
            this.hints.forEach(hint => hint.hide());
            $scope.$apply();
        });

        const offModalClick = $scope.$on('modal:click', () => {
            this.hints.forEach(hint => hint.hide());
            $scope.$apply();
        });

        const offElementClick = $rootScope.$on('element:action', () => {
            this.hints.forEach(hint => hint.hide());
        });

        $scope.$on('$destroy', () => {
            offBodyClick();
            offModalClick();
            offElementClick();
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div>
                <div ng-repeat="hint in hintsContainer.hints">
                    <hint-guide data="hint"></hint-guide>
                </div>
            </div>
        `,
        scope: { },
        controller: Hints,
        controllerAs: 'hintsContainer',
        bindToController: true
    };

};
},{}],
"24":[function(require,module,exports){
"use strict";

/*@ngInject*/
OnboardingControl.$inject = ["$rootScope"];
function OnboardingControl($rootScope) {
    this.slides = [
        {
            type: 'themes',
            component: 'themes-slide',
            title: 'Выберите фон',
            description: 'Яркий фон из нашей коллекции поднимет вам настроение.'
        },
        {
            type: 'tiles',
            component: 'tiles-slide',
            title: 'Добавьте любимые сайты',
            description: 'Разместите сайты на Пульте, чтобы они всегда были под рукой.'
        }
    ];

    const switchSlide = shift => {
        this.activeSlide = this.slides[this.activeSlideIndex += shift];
    };

    this.next = () => {
        if (this.activeSlideIndex < this.slides.length - 1) {
            switchSlide(1);
        } else {
            this.closeOnboarding();
        }
    };

    this.skip = () => {
        $rootScope.$emit('slide:next', false);
    };

    this.continue = () => {
        $rootScope.$emit('slide:next', true);
    };

    this.closeOnboarding = () => {
        this.close();
    };

    this.$onInit = () => {
        this.activeSlideIndex = 0;
        this.activeSlide = this.slides[this.activeSlideIndex];
    };
}

module.exports = {
    template: `
        <div class="onboarding-control">
            <div class="onboarding-slides">
                <div ng-repeat="slide in vm.slides" ng-if="$index === vm.activeSlideIndex">
                    <div ng-switch="slide.type">
                        <themes-slide ng-switch-when="themes" on-close="vm.next()"></themes-slide>
                        <tiles-slide ng-switch-when="tiles" on-close="vm.next()"></tiles-slide>
                    </div>
                </div>
            </div>

            <div class="onboarding-handler">
                <div class="onboarding-content">
                    <header class="onboarding-header">
                        <span class="onboarding-title" ng-bind="vm.activeSlide.title"></span>
                        <span class="onboarding-progress" ng-bind="vm.activeSlideIndex | onboardingProgress : vm.slides.length"></span>
                    </header>
                    <div class="onboarding-description">
                        <span class="onboarding-description-text" ng-bind="vm.activeSlide.description"></span>
                    </div>
                    <div class="onboarding-buttons">
                        <button class="onboarding-button" ng-click="vm.skip()">Пропустить</button>
                        <button class="onboarding-button" ng-click="vm.continue()">Продолжить</button>
                    </div>
                </div>
            </div>
        </div>
    `,
    bindings: {
        close: '&'
    },
    controller: OnboardingControl,
    controllerAs: 'vm'
};
},{}],
"25":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    OnboardingGuide.$inject = ["$scope", "$timeout"];
    function OnboardingGuide($scope, $timeout) {
        const GUIDE_RESIZE_TIMEOUT = 250;

        const offResize = $scope.$on('resize', () => {
            $timeout(() => {
                this.data.getPositionFromConfig();
            }, GUIDE_RESIZE_TIMEOUT);
        });

        $scope.$on('$destroy', () => {
            offResize();
        });

        this.data.getPositionFromConfig();
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="guide onboarding-guide {{::onboardingGuide.data.className}}"
                 ng-style="{left: onboardingGuide.data.position.left, top: onboardingGuide.data.position.top}"
                 ng-show="onboardingGuide.data.visible">

                <div class="guide-container">
                    <img class="guide-arrow">
                    <div class="bubble">
                        <div class="bubble-content">
                            <div class="bubble-normal-state">
                                <div class="bubble-icon" ng-if="onboardingGuide.data.imgUrl">
                                    <img class="bubble-icon-image" ng-src="{{::onboardingGuide.data.imgUrl}}">
                                    <div class="bubble-spacer"></div>
                                </div>
                                <label class="bubble-label" ng-bind-html="onboardingGuide.data.description | safeHtml"></label>
                            </div>
                        </div>
                    </div>
                </div>

            </div>
        `,
        scope: {
            data: '='
        },
        controller: OnboardingGuide,
        controllerAs: 'onboardingGuide',
        bindToController: true
    };
};
},{}],
"26":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    OnboardingHandler.$inject = ["$timeout"];
    function OnboardingHandler($timeout) {
        const FIRST_GUIDE_APPEARANCE_DELAY = 500;

        const switchGuide = shift => {
            this.activeGuide.visible = false;
            this.activeGuide = this.guides[this.activeGuideIndex += shift];
            this.activeGuide.visible = true;
        };

        const init = () => {
            $timeout(() => {
                this.activeGuide.visible = true;
            }, FIRST_GUIDE_APPEARANCE_DELAY);
        };

        this.activeGuideIndex = 0;
        this.activeGuide = this.guides[this.activeGuideIndex];

        this.next = () => {
            if (this.activeGuideIndex < this.guides.length - 1) {
                switchGuide(1);
            } else {
                this.closeOnboarding();
            }
        };

        this.prev = () => {
            if (this.activeGuideIndex > 0) {
                switchGuide(-1);
            }
        };

        this.nextButtonImage = () => {
            return this.activeGuideIndex === this.guides.length - 1 ?
                '/img/onboarding/onboarding-done.png' :
                '/img/onboarding/onboarding-arrow.png';
        };

        this.closeOnboarding = () => {
            this.close();
        };

        init();
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="onboarding-handler">
                <div class="onboarding-content">
                    <header class="onboarding-header">
                        <span class="onboarding-title" ng-bind="onboardingHandler.activeGuide.helpTitle"></span>
                        <span class="onboarding-progress" ng-bind="onboardingHandler.activeGuideIndex | onboardingProgress : onboardingHandler.guides.length"></span>
                    </header>
                    <div class="onboarding-description">
                        <span class="onboarding-description-text" ng-bind="onboardingHandler.activeGuide.helpText"></span>
                    </div>
                    <div class="onboarding-buttons">
                        <button class="onboarding-button" ng-click="onboardingHandler.prev()" ng-if="onboardingHandler.activeGuideIndex > 0">Вернуться</button>
                        <div class="onboarding-divider" ng-if="onboardingHandler.activeGuideIndex > 0"></div>
                        <button class="onboarding-button" ng-click="onboardingHandler.closeOnboarding()">Закрыть подсказки</button>
                    </div>
                </div>
                <button class="onboarding-next-button" ng-click="onboardingHandler.next()">
                    <img ng-src="{{onboardingHandler.nextButtonImage()}}">
                </button>
            </div>
        `,
        scope: {
            guides: '=',
            close: '&'
        },
        controller: OnboardingHandler,
        controllerAs: 'onboardingHandler',
        bindToController: true
    };
};
},{}],
"27":[function(require,module,exports){
"use strict";

/*@ngInject*/
Onboarding.$inject = ["$scope", "$rootScope", "onboardingService", "tabService"];
function Onboarding($scope, $rootScope, onboardingService, tabService) {
    const ONBOARDING_FLAG = 'onboarding-opened';
    const switchSlide = shift => {
        const activeSlideIndex = this.activeSlideIndex + shift;
        const activeSlide = this.slides[activeSlideIndex];

        if (activeSlide.type === 'url') {
            tabService.update({
                url: activeSlide.data.url
            });
            return;
        }

        this.activeSlideIndex = activeSlideIndex;
        this.activeSlide = activeSlide;
    };

    this.isOpened = false;

    this.close = () => {
        onboardingService.close();
        this.isOpened = false;

        document.body.classList.remove(ONBOARDING_FLAG);
    };

    this.handleOnboardingClick = event => {
        event.preventDefault();
        event.stopPropagation();
    };

    this.next = () => {
        if (this.activeSlideIndex < this.slides.length - 1) {
            switchSlide(1);
        } else {
            this.close();
        }
    };

    this.skip = () => {
        $rootScope.$emit('slide:next', false);
    };

    this.continue = () => {
        $rootScope.$emit('slide:next', true);
    };

    this.$onInit = () => {
        $scope.$on('body:click', this.close);
        $rootScope.$on('element:action', this.close);

        $rootScope.$on('page:loaded', () => {
            onboardingService.checkIfShouldOpen().then(should => {
                if (should) {
                    this.isOpened = true;

                    onboardingService.getSlides().then(slides => {
                        if (slides.length === 0) {
                            this.close();
                            return;
                        }

                        this.slides = slides;
                        this.activeSlideIndex = 0;
                        this.activeSlide = this.slides[this.activeSlideIndex];
                    });

                    document.body.classList.add(ONBOARDING_FLAG);
                } else {
                    // because at first opening this flag is set as true in preload.js file
                    document.body.classList.remove(ONBOARDING_FLAG);
                }
            });
        });
    };
}

module.exports = {
    template: `
        <div>
            <div ng-if="vm.isOpened && vm.slides.length > 0" class="onboarding" ng-click="vm.handleOnboardingClick($event)">

                <div class="onboarding-slides">
                    <div ng-repeat="slide in vm.slides" ng-if="$index === vm.activeSlideIndex">
                        <div ng-switch="slide.type">
                            <themes-slide ng-switch-when="themes" on-close="vm.next()"></themes-slide>
                            <tiles-slide ng-switch-when="tiles" on-close="vm.next()"></tiles-slide>
                        </div>
                    </div>
                </div>

                <div class="onboarding-control">
                    <div class="onboarding-content">
                        <header class="onboarding-header">
                            <span class="onboarding-title" ng-bind="vm.activeSlide.title"></span>
                            <span class="onboarding-progress" ng-bind="vm.activeSlideIndex | onboardingProgress : vm.slides.length"></span>
                        </header>
                        <div class="onboarding-description">
                            <span class="onboarding-description-text" ng-bind="vm.activeSlide.description"></span>
                        </div>
                    </div>
                    <div class="onboarding-buttons">
                        <button class="onboarding-skip-button action-button secondary-button" ng-click="vm.skip()">Пропустить</button>
                        <button class="onboarding-continue-button action-button primary-button" ng-click="vm.continue()" ng-bind="vm.activeSlide.actionText"></button>
                    </div>
                </div>
            </div>
        </div>
    `,
    bindings: { },
    controller: Onboarding,
    controllerAs: 'vm'
};
},{}],
"28":[function(require,module,exports){
"use strict";

/*@ngInject*/
ThemesSlide.$inject = ["$rootScope", "themesService"];
function ThemesSlide($rootScope, themesService) {
    let offSlideNext;

    this.selectTheme = index => {
        this.selectedThemeIndex = index;
        this.applySelected();
    };

    this.applySelected = () => {
        const themeName = this.themes[this.selectedThemeIndex].name;
        themesService.activeTheme = themesService.getThemeByName(themeName);
    };

    this.$onInit = () => {
        this.selectedThemeIndex = 0;
        this.themes = themesService.onboardingThemes;

        if (themesService.onboardingThemes.length === 0 ) {
            this.onClose();
            return;
        }

        offSlideNext = $rootScope.$on('slide:next', ($event, apply) => {
            if (!apply) {
                this.selectTheme(0);
            }

            this.onClose();
        });
    };

    this.$onDestroy = () => {
        if (offSlideNext) {
            offSlideNext();
        }
    };
}

module.exports = {
    template: `
        <div class="slide-content">
            <span class="slide-title">Настройка пульта</span>
            <div class="slide-items">
                <div
                    class="slide-item themes-slide-item selectable-item"
                    ng-repeat="theme in vm.themes"
                >
                    <theme-preview
                        ng-click="vm.selectTheme($index)"
                        theme-image="{{theme.image}}">
                    </theme-preview>
                    <div ng-if="$index === vm.selectedThemeIndex" class="selectable-item-overlay">
                        <div class="selectable-item-overlay-check">
                            <checkmark></checkmark>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `,
    bindings: {
        onClose: '&'
    },
    controller: ThemesSlide,
    controllerAs: 'vm'
};
},{}],
"29":[function(require,module,exports){
"use strict";

/*@ngInject*/
TilesSlide.$inject = ["$rootScope", "boardsService", "siteSerializer"];
function TilesSlide($rootScope, boardsService, siteSerializer) {
    const TILES_FOR_BOARD = 12;
    let offSlideNext;

    this.isSelected = index => {
        return this.selected.includes(index);
    };

    this.toggleTile = tileIndex => {
        const position = this.selected.indexOf(tileIndex);

        if (position !== -1) {
            this.selected.splice(position, 1);
            return;
        }

        this.selected.push(tileIndex);
    };

    this.applySelected = () => {
        const newTiles = siteSerializer.serialize(this.tiles.filter((tile, index) => this.isSelected(index)));
        const boards = [];

        while (newTiles.length > 0) {
            boards.push({ tiles: newTiles.splice(0, TILES_FOR_BOARD) });
        }

        boardsService.boardsList.resetBoards(boards);
        boardsService.sync();
    };

    this.$onInit = () => {
        // mark selected first 12 tiles
        this.selected = new Array(TILES_FOR_BOARD).fill(null).map((item, index) => index);
        this.tiles = boardsService.boardsList.getAllTiles();

        offSlideNext = $rootScope.$on('slide:next', ($event, apply) => {
            if (apply) {
                this.applySelected();
            }

            this.onClose();
        });
    };

    this.$onDestroy = () => {
        offSlideNext();
    };
}

module.exports = {
    template: `
        <div class="slide-content">
            <span class="slide-title">Настройка пульта</span>
            <ul class="slide-items" suggests-tile-layout="medium">
                <li class="tile-item medium recommendation-tile recommendation-repeat slide-item selectable-item"
                    ng-repeat="tile in vm.tiles"
                    ng-click="vm.toggleTile($index)">
                    <tile-component tile="tile" no-controls="true"></tile-component>
                    <div ng-if="vm.isSelected($index)" class="selectable-item-overlay">
                        <div class="selectable-item-overlay-check">
                            <checkmark></checkmark>
                        </div>
                    </div>
                </li>
            </ul>
        </div>
    `,
    bindings: {
        onClose: '&'
    },
    controller: TilesSlide,
    controllerAs: 'vm'
};
},{}],
"30":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    ShortcutMenu.$inject = ["$scope", "$rootScope", "tabService", "themesService", "notificationsService", "ngDialog"];
    function ShortcutMenu($scope, $rootScope, tabService, themesService, notificationsService, ngDialog) {
        this.linkItems = [
            { title: 'История', url: 'chrome://history', itemClass: 'history' },
            { title: 'Загрузки', url: 'chrome://downloads', itemClass: 'downloads' },
            { title: 'Закладки', url: 'chrome://bookmarks/', itemClass: 'favorites' }
        ];

        this.notificationsCenterIsOpened = false;

        // "Скачанные файлы" extension (the cleaned Amigo download page) has a fixed id.
        // If it is installed, it opens its page in this tab; otherwise the standard chrome://downloads/ is used.
        const DOWNLOADS_EXTENSION_ID = 'llhmkeckmmlocaeoejlhmlipmfileimk';
        const DOWNLOADS_ANSWER_TIMEOUT = 3000;

        const openDownloads = () => {
            let handled = false;
            const fallback = () => {
                if (!handled) {
                    handled = true;
                    tabService.update({ url: 'chrome://downloads/' });
                }
            };
            const timer = setTimeout(fallback, DOWNLOADS_ANSWER_TIMEOUT); // installed but not answering

            try {
                chrome.runtime.sendMessage(DOWNLOADS_EXTENSION_ID, { type: 'open-downloads' }, response => {
                    void chrome.runtime.lastError; // "Could not establish connection": not installed or disabled
                    clearTimeout(timer);
                    if (response && response.ok) {
                        handled = true;
                    } else {
                        fallback();
                    }
                });
            } catch (e) {
                clearTimeout(timer);
                fallback();
            }
        };

        // Firefox does not let extensions open about:history / about:downloads / about:library,
        // so on Firefox the menu shows the browser's own keyboard shortcut instead.
        const IS_FIREFOX = chrome.runtime.getURL('').indexOf('moz-extension:') === 0;
        const FIREFOX_HINTS = {
            'chrome://history': 'История в Firefox: Ctrl+H (боковая панель) или Ctrl+Shift+H (Библиотека)',
            'chrome://downloads': 'Загрузки в Firefox: Ctrl+Shift+Y',
            'chrome://bookmarks/': 'Закладки в Firefox: Ctrl+Shift+O (Библиотека) или Ctrl+B (боковая панель)'
        };
        let hintTimer = null;
        this.hint = '';

        this.openLink = url => {
            $scope.$emit('element:action');

            // all-in-one extension: its own History / Bookmarks / Downloads pages (unless turned off in settings)
            if (window.PULT_PAGES && window.PULT_PAGES[url]) {
                chrome.storage.local.get('open_own_pages', r => {
                    const own = true;
                    tabService.update({ url: own ? chrome.runtime.getURL(window.PULT_PAGES[url]) : url });
                });
                return;
            }

            if (IS_FIREFOX && FIREFOX_HINTS[url]) {
                this.hint = FIREFOX_HINTS[url];
                clearTimeout(hintTimer);
                hintTimer = setTimeout(() => { $scope.$applyAsync(() => { this.hint = ''; }); }, 6000);
                return;
            }

            if (/^chrome:\/\/downloads/.test(url)) {
                openDownloads();
                return;
            }

            tabService.update({ url });
        };

        this.openSettings = $event => {
            $event.stopPropagation();
            $scope.$emit('element:action');

            let settingsDialog = ngDialog.open({
                template: '<settings-dialog></settings-dialog>',
                plain: true,
                className: 'settings-dialog',
                appendTo: 'body'
            });

            settingsDialog.closePromise.then(data => {
                settingsDialog = null;
            });
        };

        this.notificationsCount = () => {
            return notificationsService.newNotificationsCount;
        };

        this.toggleNotificationsCenter = $event => {
            $event.stopPropagation();
            notificationsService.toggle();
        };

        this.notificationsCenterIsOpened = () => {
            return notificationsService.isOpened;
        };

        this.hasNotifications = () => {
            return notificationsService.notificationsCount > 0;
        };

        this.hasThemes = () => {
            return themesService.hasThemes;
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="shortcut-menu-wrapper">
                <menu class="shortcut-menu">
                    <li class="shortcut-link" ng-repeat="item in vm.linkItems">
                        <button class="shortcut-title" ng-click="vm.openLink(item.url)">{{::item.title}}</button>
                    </li>
                    <li class="shortcut-link settings-shortcut">
                        <button class="shortcut-title" ng-click="vm.openSettings($event)">Настройки пульта</button>
                    </li>
                </menu>
                <div class="ff-shortcut-hint" ng-if="vm.hint" ng-click="vm.hint = ''" style="position:fixed;right:20px;top:56px;z-index:1000;max-width:360px;padding:10px 14px;border-radius:6px;background:rgba(0,0,0,.82);color:#fff;font-size:13px;line-height:1.4;white-space:normal;cursor:pointer;">{{vm.hint}}</div>
            </div>
        `,
        scope: { },
        controller: ShortcutMenu,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"31":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    Counter.$inject = ["watchService"];
    function Counter(watchService) {
        const setCountClass = count => {
            if (count > 99) {
                this.countClass = 'three-letters';
            } else if (count > 9) {
                this.countClass = 'two-letters';
            } else if (count === 0) {
                this.countClass = 'zero-count';
            } else {
                this.countClass = '';
            }
        };

        const self = this;

        watchService.addWatchedProperty({
            obj: self,
            propName: 'count',
            initialValue: self.count,
            onChange: setCountClass
        });

        setCountClass(this.count);
    }

    return {
        restrict: 'E',
        template: `
            <div class="counter {{counter.countClass}}"
                ng-bind="counter.count | notificationCount" ng-if="counter.count > 0">
            </div>
        `,
        scope: {
            count: '='
        },
        controller: Counter,
        controllerAs: 'counter',
        bindToController: true
    };
};
},{}],
"32":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    NotificationsCenter.$inject = ["$scope", "$rootScope", "$element", "$timeout", "notificationsService", "notificationActionHandler", "metricService"];
    function NotificationsCenter($scope, $rootScope, $element, $timeout, notificationsService, notificationActionHandler, metricService) {
        let chunks = 1;

        const setNotifications = () => {
            this.notifications = notificationsService.getNotifications(chunks);
        };

        this.notifications = [ ];

        this.handleCenterClick = $event => {
            $event.stopPropagation();
        };

        this.handleNotificationClick = notification => {
            return metricService.send('notification_clicked', [notification.bannerId]).then(() => {
                return notificationActionHandler.handleAction(notification).then(() => notificationsService.close());
            });
        };

        this.hasMore = () => {
            return this.notifications.length < notificationsService.notificationsCount;
        };

        this.getMore = () => {
            chunks++;
            setNotifications();
        };

        this.close = () => {
            notificationsService.close();
        };

        const offBodyClick = $scope.$on('body:click', this.close);

        const offElementClick = $rootScope.$on('element:action', this.close);

        $scope.$on('$destroy', () => {
            offBodyClick();
            offElementClick();
        });

        setNotifications();
    }

    return {
        restrict: 'E',
        template: `
            <div class="notifications-content-outer-wrapper" ng-click="vm.handleCenterClick($event)">
                <div class="notifications-content-inner-wrapper">
                    <div class="notifications-content">
                        <ul class="notifications">
                            <li class="notification"
                                ng-repeat="notification in vm.notifications track by notification.bannerId"
                                ng-class="{ 'is-new': !notification.viewed }"
                                ng-click="vm.handleNotificationClick(notification)">
                                <div class="notification-image-block">
                                    <img class="notification-image" ng-src="{{ notification.image }}">
                                    <div class="notification-new-sign"></div>
                                </div>
                                <span class="notification-text"
                                    ng-bind-html="notification.text | insertNbsp"></span>
                            </li>
                        </ul>
                        <button class="notifications-more-button"
                                ng-if="vm.hasMore()" ng-click="vm.getMore()">Показать еще</button>
                    </div>
                    <button class="notifications-close-button" ng-click="vm.close()"></button>
                </div>
                <div class="notifications-arrow-wrapper">
                    <div class="notifications-arrow"></div>
                </div>
            </div>
        `,
        scope: {
            count: '='
        },
        controller: NotificationsCenter,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"33":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    function ContentOverlay() {
        this.handleNoCloseZoneClick = $event => {
            $event.preventDefault();
            $event.stopPropagation();
        };
    }

    return {
        restrict: 'E',
        template: `
            <div class="content-overlay">
                <div class="no-close-zone" ng-click="contentOverlay.handleNoCloseZoneClick($event);"></div>
                <div class="dialog-close-button"></div>
            </div>
        `,
        replace: true,
        scope: {},
        controller: ContentOverlay,
        controllerAs: 'contentOverlay',
        bindToController: true
    };
};

},{}],
"34":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/  function() {

    /*@ngInject*/
    ExpandableOverlay.$inject = ["$scope", "$element", "$snap", "$rootScope", "$window"];
    function ExpandableOverlay($scope, $element, $snap, $rootScope, $window) {

        const surf = $snap('.expandable-overlay');

        const screenSize = () => {
            const screenWidth = $window.innerWidth;
            const screenHeight = $window.innerHeight;
            return Math.sqrt(screenWidth*screenWidth + screenHeight*screenHeight);
        };

        const expand = (x, y, color) => {
            const circle = surf.circle(x, y, 20);
            circle.attr({
                fill: color
            });
            circle.animate({
                cx: x,
                cy: y,
                r: screenSize(),
                fill: 'white'
            }, 160);
        };

        const off = $rootScope.$on('tile:expand', (event, data) => {
            const tileInfo = data.tileEvent;
            const color = data.color;
            const x = tileInfo.clientX - tileInfo.layerX + tileInfo.target.clientWidth/2;
            const y = tileInfo.clientY - tileInfo.layerY + tileInfo.target.clientHeight/2;
            $element.addClass('visible');
            expand(x, y, color);
        });

        $scope.$on('$destroy', event => {
            off();
        });
    }

    return {
        restrict: 'E',
        template: '<svg xmlns="http://www.w3.org/2000/svg" class="expandable-overlay" style="width: 100%; height: 100%"></svg>',
        replace: true,
        scope: {},
        controller: ExpandableOverlay,
        controllerAs: 'expandableOverlay',
        bindToController: true
    };
};
},{}],
"35":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    function ConfirmTileAddBlock() {

    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="restore-block confirm-tile-add-block">
                <span>Вы добавили {{vm.addedCount}} сайтов</span>
                <button type="button" class="link" ng-click="vm.onCancel()">Отменить</button>
                <button type="button" class="link" ng-click="vm.onCloseWindow()">Добавить</button>
                <button class="close" type="button" ng-click="vm.onHide()"></button>
            </div>
        `,
        scope: {
            addedCount: '@',
            onHide: '&',
            onCancel: '&',
            onCloseWindow: '&'
        },
        controller: ConfirmTileAddBlock,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"36":[function(require,module,exports){
"use strict";

/*@ngInject*/
DialogWrapper.$inject = ["$scope", "$rootScope", "$element", "ngDialog"];
function DialogWrapper($scope, $rootScope, $element, ngDialog) {
    const SCROLLBAR_SAFE_ZONE_SIZE = 30;
    const el = $element[0];

    const hasScrollbar = () => {
        return el.scrollHeight > el.clientHeight;
    };

    this.onContentClick = event => {
        event.stopPropagation();
        $rootScope.$emit('dialog:click');
    };

    this.close = () => {
        ngDialog.close(this.dialogId);
    };

    this.onWrapperClick = event => {
        if (hasScrollbar() && window.innerWidth - event.clientX <= SCROLLBAR_SAFE_ZONE_SIZE) {
            return;
        }

        this.close();
    };
}

module.exports = {
    transclude: true,
    template: `
        <div class="dialog-wrapper" ng-click="vm.onWrapperClick($event)">
            <close-icon class="dialog-close-button" ng-click="vm.close()"></close-icon>
            <header class="dialog-header"></header>
            <main class="dialog-main">
                <aside class="dialog-left-side"></aside>
                <div class="dialog-content-wrapper" ng-click="vm.onContentClick($event)">
                    <ng-transclude></ng-transclude>
                </div>
                <aside class="dialog-right-side"></aside>
            </main>
        </div>
    `,
    bindings: {
        dialogId: '@'
    },
    controller: DialogWrapper,
    controllerAs: 'vm'
};
},{}],
"37":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    RestoreBlock.$inject = ["$rootScope", "$scope", "$q", "boardsService"];
    function RestoreBlock($rootScope, $scope, $q, boardsService) {
        let visible = false;
        let deletedTiles = [];

        const offRemove = $rootScope.$on('grid:remove', ($event, tileInfo) => {

            deletedTiles.unshift(tileInfo);

            this.show();

            if (deletedTiles.length === 2) {
                $scope.$emit('hints:restoreTile');
            }
        });

        const offClick = $rootScope.$on('element:action', () => {
            if (visible) {
                this.hide();
            }
        });

        $scope.$on('$destroy', () => {
            offRemove();
            offClick();
        });

        this.multiple = () => {
            return deletedTiles.length > 1;
        };

        this.visible = () => {
            return visible;
        };

        this.show = () => {
            visible = true;
        };

        this.hide = () => {
            deletedTiles = [];
            visible = false;
            boardsService.sync();
        };

        this.restore = () => {
            const last = deletedTiles.shift();

            boardsService.restoreTile(last);

            if (deletedTiles.length === 0) {
                this.hide();
            }

            return boardsService.sync();
        };

        this.restoreAll = () => {
            deletedTiles.forEach(deleted => boardsService.restoreTile(deleted));
            this.hide();
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="restore-block" ng-show="restoreBlock.visible()">
                <span>Сайт удален из списка.</span>
                <span class="h-spacer-20"></span>
                <button type="button" class="link" ng-click="restoreBlock.restore()">Отменить</button>
                <span class="h-spacer-20"></span>
                                <span ng-if="restoreBlock.multiple()">
                                    <button type="button" class="link" ng-click="restoreBlock.restoreAll()">Восстановить все</button>
                                    <span class="h-spacer-20"></span>
                                </span>
                <button class="close" type="button" ng-click="restoreBlock.hide()"></button>
            </div>
        `,
        scope: { },
        controller: RestoreBlock,
        controllerAs: 'restoreBlock',
        bindToController: true
    };
};
},{}],
"38":[function(require,module,exports){
"use strict";

/*@ngInject*/
function PresetPreview() {

}

module.exports = {
    template: `
        <div class="preset-preview">
            <div class="preset-preview-image" ng-style="{ backgroundImage: (vm.preset.preview | bgImage)}">
                <div class="preset-preview-expander"></div>
            </div>
            <div class="preset-preview-new-label" ng-if="vm.preset.isNew">
                <div class="new-label-container">
                    <span class="new-label-text">Новая</span>
                </div>
            </div>
            <span class="preset-preview-title" ng-bind="vm.preset.title"></span>
            <span class="preset-preview-description"
                ng-bind="vm.preset.description"
                title="{{vm.preset.description}}"
            ></span>
        </div>
    `,
    bindings: {
        preset: '<'
    },
    controller: PresetPreview,
    controllerAs: 'vm'
};
},{}],
"39":[function(require,module,exports){
"use strict";

/*@ngInject*/
Presets.$inject = ["$rootScope", "presetsService"];
function Presets($rootScope, presetsService) {

    const loadPresets = () => {
        return presetsService.load();
    };

    let offPageLoaded;
    let offPresetsApplied;

    this.$onInit = () => {
        offPageLoaded = $rootScope.$on('page:loaded', loadPresets);
        offPresetsApplied = $rootScope.$on('presets:applied', loadPresets);
    };

    this.$onDestroy = () => {
        offPresetsApplied();
        offPageLoaded();
    };
}

module.exports = {
    template: `
        <div></div>
    `,
    bindings: { },
    controller: Presets,
    controllerAs: 'vm'
};
},{}],
"40":[function(require,module,exports){
"use strict";

/*@ngInject*/
PresetsDialog.$inject = ["$scope", "imageLoader"];
function PresetsDialog($scope, imageLoader) {
    const loadImage = () => {
        const image = this.presetInfo.preview;

        if (!image) {
            this.noImage = true;
            this.backgroundStyle = { };
            this.loading = false;
            return;
        }

        imageLoader.load(image).then(imageUrl => {
            this.noImage = false;
            this.backgroundStyle = {
                backgroundImage: `url(${imageUrl})`
            };
        }).catch(() => {
            this.noImage = true;
            this.backgroundStyle = { };
        }).finally(() => {
            this.loading = false;
        });
    };

    this.$onInit = () => {
        this.presetInfo = $scope.$parent.presetInfo;
        this.closeThisDialog = $scope.$parent.closeThisDialog; //ng-dialog method

        this.loading = true;
        this.noImage = false;
        this.backgroundStyle = {

        };

        if (this.presetInfo.alreadyApplied) {
            this.title = 'Вы уже устанавливали эту коллекцию';
            this.installButtonText = 'Установить еще раз';
        } else {
            this.title = 'Установить коллекцию?';
            this.installButtonText = 'Установить';
        }

        loadImage();
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="presets-content dialog-content">
            <close-icon class="dialog-close-button presets-close-button" ng-click="vm.closeThisDialog()"></close-icon>
            <div class="presets-preview" ng-style="vm.backgroundStyle" ng-class="{'no-image': vm.noImage}">
                <div class="spinner" ng-if="vm.loading"></div>
            </div>
            <div class="presets-description">
                <span class="presets-description-title" ng-bind="::vm.title"></span>
                <span class="presets-description-text">На Пульт добавится новый экран со всеми ссылками выбранной коллекции.</span>
                <div class="presets-buttons">
                    <button class="action-button primary-button" ng-click="vm.closeThisDialog('ok')" ng-bind="::vm.installButtonText"></button>
                    <button class="action-button secondary-button" ng-click="vm.closeThisDialog()">Отмена</button>
                </div>
            </div>
        </div>
    `,
    bindings: { },
    controller: PresetsDialog,
    controllerAs: 'vm'
};
},{}],
"41":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    function ContentPromo() {

        this.backgroundImage = `url(${this.promo.extendedInfo.image})`;
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="bubble-content content-promo" ng-style="{ 'background-image': vm.backgroundImage }">
                    <div class="bubble-normal-state">
                        <span class="bubble-label"
                            ng-style="{ color: vm.promo.action.color || '#000000' }"
                            ng-bind-html="vm.promo.action.text | insertNbsp"></span>
                    </div>

                    <div class="bubble-hover-state">
                        <a ng-href="#/{{vm.promo.bannerId}}" class="bubble-action-button" ng-click="vm.onAction()">
                            <span ng-style="{ color: vm.promo.action.color || '#000000' }" class="bubble-label"
                                ng-bind-html="vm.promo.backText | insertNbsp"></span>
                        </a>
                        <div class="bubble-spacer"></div>
                        <a ng-href="#/{{vm.promo.bannerId}}" class="bubble-close-button" ng-click="vm.onHide()">
                            <div class="bubble-close-overlay"></div>
                            <i class="bubble-close-cross"></i>
                        </a>
                    </div>
                </div>
        `,
        scope: {
            promo: '=',
            onAction: '&',
            onHide: '&'
        },
        controller: ContentPromo,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"42":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    PromoBlock.$inject = ["$scope", "$element", "$rootScope", "$interval", "$animate", "boardsService", "promoMetaService", "promoActionHandler", "promoService", "arrayUtils"];
    function PromoBlock($scope, $element, $rootScope, $interval, $animate, boardsService, promoMetaService, promoActionHandler, promoService, arrayUtils) {
        const INTERVAL = 60000;
        let intervalPromise;
        let promos = [];
        let promoLoaded = false;
        let promoCount = 0;
        let currentPromoIndex = 0;

        const getNextIndex = () => arrayUtils.getNextIndex(promoCount, currentPromoIndex);

        const showElement = () => {
            if (promoCount === 0) {
                return;
            }
            return $animate.removeClass($element, 'promo-change');
        };

        const hideElement = () => {
            if (promoCount === 0) {
                return;
            }
            return $animate.addClass($element, 'promo-change');
        };

        const filterAddedToGrid = items => boardsService.filterSites(items);

        const notifyElementAction = () => $scope.$emit('element:action');

        const notifyPromoShow = promo => {
            if (angular.isFunction(this.onShow) && promo) {
                this.onShow({ promo });
            }
        };

        const notifyPromoHide = promo => {
            if (angular.isFunction(this.onHide) && promo) {
                this.onHide({ promo });
            }
        };

        const notifyPromoAction = promo => {
            if (angular.isFunction(this.onAction) && promo) {
                this.onAction({ promo });
            }
        };

        const showNextPromo = () => {
            const nextIndex = getNextIndex();

            hideElement()
                .then(() => {
                    return $scope.$apply(() => {
                        currentPromoIndex = nextIndex;
                    });
                })
                .then(() => {
                    return $scope.$apply(showElement);
                })
                .then(() => {
                    notifyPromoShow(this.getCurrentPromo());
                });
        };

        const disableRefresh = () => {
            if (intervalPromise) {
                $interval.cancel(intervalPromise);
            }
        };

        const enableRefresh = () => {
            if (promoCount < 2) {
                return;
            }

            disableRefresh();

            intervalPromise = $interval(showNextPromo, INTERVAL);
        };

        const load = () => {
            return promoService
                .getPromo()
                .then(filterAddedToGrid)
                .then(result => {
                    promos = result;
                })
                .catch(() => {
                    promos = [];
                })
                .finally(() => {
                    const newPromoCount = promos.length;

                    if (newPromoCount === promoCount) {
                        return; // No changes
                    }

                    promoLoaded = true;
                    promoCount = newPromoCount;

                    currentPromoIndex = 0;

                    notifyPromoShow(this.getCurrentPromo());

                    enableRefresh();
                });
        };

        this.getCurrentPromo = () => promos[currentPromoIndex];

        this.hasPromos = () => promoCount > 0;

        this.handleMouseEnter = () => {
            disableRefresh();
        };

        this.handleMouseLeave = () => {
            enableRefresh();
        };

        this.handleActionClick = () => {
            const promo = this.getCurrentPromo();

            return hideElement()
                .then(() => disableRefresh())
                .then(() => promoMetaService.saveMetaFromPromo(promo))
                .then(() => promoActionHandler.handleAction(promo.action))
                .then((actionData) => {
                    if (angular.isObject(actionData) && actionData.hideThen) {
                        return promoService.markHidden(promo);
                    }

                    return true;
                })
                .then(() => notifyPromoAction(promo))
                .then(() => notifyElementAction())
                .then(() => load())
                .then(() => showElement())
                .catch(err => {
                    void 0;
                });
        };

        this.handleHideClick = () => {
            const promo = this.getCurrentPromo();

            hideElement()
                .then(() => promoService.markHidden(promo))
                .then(() => notifyPromoHide(promo))
                .then(() => notifyElementAction())
                .then(() => load())
                .then(() => showElement())
                .catch(err => {
                    void 0;
                });
        };

        $rootScope.$on('grid:add', load);
        $rootScope.$on('grid:remove', load);
        $rootScope.$on('grid:loaded', load);
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div ng-show="vm.hasPromos() && vm.isEnabled()"
                    class="bubble promo-tile"
                    ng-mouseenter="vm.handleMouseEnter()"
                    ng-mouseleave="vm.handleMouseLeave()"
                    ng-switch="vm.getCurrentPromo().displayType">

                <!-- Content promo -->
                <content-promo ng-switch-when="content" promo="vm.getCurrentPromo()" on-action="vm.handleActionClick()" on-hide="vm.handleHideClick()"></content-promo>
                <!-- Default promo -->
                <site-promo ng-switch-default promo="vm.getCurrentPromo()" on-action="vm.handleActionClick()" on-hide="vm.handleHideClick()"></site-promo>

            </div>
        `,
        scope: {
            isEnabled: '&',
            onShow: '&',
            onHide: '&',
            onAction: '&'
        },
        controller: PromoBlock,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"43":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    PromoContainer.$inject = ["metricService", "onboardingService", "hintsService"];
    function PromoContainer(metricService, onboardingService, hintsService) {
        this.showPromo = promo => {
            return metricService.send('show_promo', [promo.bannerId]);
        };

        this.hidePromo = promo => {
            return metricService.send('promo_hidden', [promo.bannerId]);
        };

        this.handleAction = promo => {
            return metricService.send('promo_clicked', [promo.bannerId]);
        };

        this.isEnabled = ()  => {
            return !(onboardingService.visible || hintsService.hintDisplayed);
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <aside class="promo-container">
                <promo-block is-enabled="promoContainer.isEnabled()"
                             on-action="promoContainer.handleAction(promo)"
                             on-hide="promoContainer.hidePromo(promo)"
                             on-show="promoContainer.showPromo(promo)"></promo-block>
            </aside>
        `,
        scope: { },
        controller: PromoContainer,
        controllerAs: 'promoContainer',
        bindToController: true
    };
};
},{}],
"44":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    function SitePromo() {

    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="bubble-content site-promo" ng-style="{ 'background-color': vm.promo.background.color }">
                    <div class="bubble-normal-state">
                        <img class="bubble-image" ng-src="{{vm.promo.icon.url}}">
                        <div class="bubble-spacer"></div>
                        <label class="bubble-label" ng-style="{ color: vm.promo.action.color || '#000000' }"
                            ng-bind-html="vm.promo.action.text | insertNbsp"></label>
                    </div>

                    <div class="bubble-hover-state">
                        <a ng-href="#/{{vm.promo.bannerId}}" class="bubble-action-button" ng-click="vm.onAction()">
                            <span ng-style="{ color: vm.promo.action.color || '#000000' }" class="bubble-label"
                                ng-bind-html="vm.promo.backText | insertNbsp"></span>
                        </a>
                        <div class="bubble-spacer"></div>
                        <a ng-href="#/{{vm.promo.bannerId}}" class="bubble-close-button" ng-click="vm.onHide()">
                            <div class="bubble-close-overlay"></div>
                            <i class="bubble-close-cross"></i>
                        </a>
                    </div>
                </div>
        `,
        scope: {
            promo: '=',
            onAction: '&',
            onHide: '&'
        },
        controller: SitePromo,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"45":[function(require,module,exports){
"use strict";

/*@ngInject*/
SearchForm.$inject = ["$q", "Suggests", "searchSuggestsService", "searchFavoritesService", "searchExampleService", "overlayService", "tabService", "linkHandler"];
function SearchForm($q, Suggests, searchSuggestsService, searchFavoritesService, searchExampleService, overlayService,
                    tabService, linkHandler) {
    const getExample = () => {
        return searchExampleService.getExample().then(example => {
            this.example = example;
        });
    };

    // Ответы приходят не по порядку: показываем только ответ на последний запрос
    let suggestSeq = 0;
    this.refreshSuggests = () => {
        const seq = ++suggestSeq;
        return $q.all([
            searchSuggestsService.createSuggestsForQuery(this.formInfo.query),
            searchFavoritesService.getFavoritesByQuery(this.formInfo.query)
        ]).then(data => {
            if (seq !== suggestSeq) return;
            this.suggests = new Suggests({ items: data[0] });
            this.favorites = data[1];
        });
    };

    this.clearSuggests = () => {
        this.favorites = [];
        this.suggests = new Suggests({ items: searchSuggestsService.initSuggestsWithQuery(this.formInfo.query) });
    };

    this.chooseSuggest = index => {
        let suggest;

        // When choosing first suggest (i.e that one which was created from user's input)
        // update it manually with the newest value (so don't wait other suggests update)
        if (index === 0) {
            suggest = searchSuggestsService.getFirstSuggest(this.formInfo.query);
        } else {
            suggest = this.suggests.getItem(index);
        }

        const url = suggest.getUrl();

        this.clearSuggests();
        tabService.update({ url });
    };

    this.chooseFavorite = (tile, data) => {
        linkHandler.handleAction('expand-and-open', tile.url, data);
    };

    this.changeFocus = value => {
        this.formInfo.focused = value;
    };

    this.changeOverlay = value => {
        this.formInfo.hasOverlay = value;
    };

    this.changeQuery = value => {
        this.formInfo.query = value;
    };

    this.handleOverlayClick = $event => {
        $event.stopPropagation();
        this.unfocus();
    };

    this.handleContentClick = $event => {
        $event.stopPropagation();
        this.formInfo.focused = false;
    };

    this.unfocus = () => {
        this.clearSuggests();
        this.formInfo.focused = false;
        this.formInfo.hasOverlay = false;
        overlayService.hide('search');
    };

    this.hasSuggests = () => {
        return this.suggests.length + this.favorites.length > 1;
    };

    this.$onInit = () => {
        this.suggests = new Suggests({ items: searchSuggestsService.initSuggestsWithQuery('') });
        this.favorites = [];
        getExample();

        this.formInfo = {
            query: '',
            focused: false,
            hasOverlay: false
        };
    };
}

module.exports = {
    template: `
        <div>
            <div class="search internet-search"
                ng-class="{'with-overlay': vm.formInfo.hasOverlay}"
                ng-click="vm.handleContentClick($event)">
                <search-input suggests="vm.suggests"
                              form-info="vm.formInfo"
                              example="vm.example"
                              refresh-suggests="vm.refreshSuggests()"
                              clear-suggests="vm.clearSuggests()"
                              choose-suggest="vm.chooseSuggest(index)"
                              change-focus="vm.changeFocus(value)"
                              change-overlay="vm.changeOverlay(value)"
                              change-query="vm.changeQuery(value)">
                </search-input>
                <search-suggests ng-show="vm.hasSuggests()"
                                 suggests="vm.suggests"
                                 favorites="vm.favorites"
                                 choose-suggest="vm.chooseSuggest(index)"
                                 choose-favorite="vm.chooseFavorite(tile, data)">
                </search-suggests>
            </div>
            <content-overlay ng-if="vm.formInfo.hasOverlay" ng-click="vm.handleOverlayClick($event)"></content-overlay>
        </div>
    `,
    bindings: { },
    controller: SearchForm,
    controllerAs: 'vm'
};
},{}],
"46":[function(require,module,exports){
"use strict";

/*@ngInject*/
SearchInput.$inject = ["$rootScope", "$element", "$timeout", "$window", "overlayService", "keyCodes", "arrayUtils", "watchService", "tabService", "metricService", "specificValues"];
function SearchInput($rootScope, $element, $timeout, $window, overlayService, keyCodes,
                     arrayUtils, watchService, tabService, metricService, specificValues) {
    const self = this;
    let changedInputFlag = false;
    let inputEl;

    const onQueryChange = query => {
        this.changeQuery({ value: query });

        if (changedInputFlag || query === '') {
            if (!this.isEmptyQuery()) {
                this.changeOverlay({ value: true });
                overlayService.show('search');
            } else {
                this.changeOverlay({ value: false });
                overlayService.hide('search');
            }

            $window.requestAnimationFrame(() => {
                this.refreshSuggests();
            });

            changedInputFlag = false;
        }
    };

    const inputDispatch = eventName => {
        if (!inputEl) {
            inputEl = $element.find('input')[0];
        }

        inputEl.dispatchEvent(new CustomEvent(eventName));
    };

    this.makeSelected = index => {
        this.suggests.selectItem(index);
        this.query = this.suggests.getItem(index).text;
    };

    this.handleInputKeyDown = $event => {
        $event.stopPropagation();
        switch ($event.which) {
            case keyCodes.LEFT_ARROW:
                break;
            case keyCodes.RIGHT_ARROW:
                void 0;
                if (this.suggests.selectedIndex !== 0) {
                    this.refreshSuggests();
                }
                break;
            case keyCodes.UP_ARROW:
                $event.preventDefault();
                this.makeSelected(arrayUtils.getPrevIndex(this.suggests.length, this.suggests.selectedIndex));
                break;

            case keyCodes.DOWN_ARROW:
                $event.preventDefault();
                this.makeSelected(arrayUtils.getNextIndex(this.suggests.length, this.suggests.selectedIndex));
                break;

            case keyCodes.ENTER:
                $event.preventDefault();
                this.chooseSuggest({ index: this.suggests.selectedIndex });
                break;

            case keyCodes.ESCAPE:
                $event.preventDefault();
                if (this.suggests.length > 1) {
                    this.makeSelected(0);
                    this.clearSuggests();
                } else {
                    changedInputFlag = true;
                    this.query = '';
                }
                break;
            default:
                if (this.isEmptyQuery()) {
                    $timeout(() => {
                        inputDispatch('changeEmpty');
                    });
                }
                changedInputFlag = true;
                break;
        }
    };

    this.handleInputPaste = $event => {
        $event.stopPropagation();
        changedInputFlag = true;
    };

    this.handleInputClick = $event => {
        $event.stopPropagation();
        $rootScope.$emit('element:action');
    };

    this.handleInputFocus = $event => {
        $event.stopPropagation();
        this.changeFocus({ value: true });
    };

    this.handleInputBlur = $event => {
        $event.stopPropagation();
        this.changeFocus({ value: false });
    };

    this.submitSelectedSuggest = $event => {
        $event.preventDefault();
        $event.stopPropagation();
        this.chooseSuggest({ index: this.suggests.selectedIndex });
    };

    this.engines = () => window.AmigoSearch.engines();
    this.engine = () => window.AmigoSearch.current();
    this.engineKeyword = this.engine().keyword;
    this.selectEngine = () => {
        window.AmigoSearch.select(this.engineKeyword);
    };
    window.AmigoSearch.onChange(() => {
        this.engineKeyword = this.engine().keyword;
        $rootScope.$evalAsync();
    });

    this.isEmptyQuery = () => {
        return this.query === '';
    };

    this.hasExample = () => {
        const example = this.example;
        return example && example.text && example.text !== '';
    };

    this.openExample = event => {
        event.preventDefault();

        const gp = specificValues.getValue('RFR_VALUE');
        const params = gp ? [ gp ] : [ ];

        return metricService.send('search_example_click', params).then(() => {
            const url = this.example.link;
            const which = event.which;

            if (which === 1) {
                tabService.update({ url });
            } else if (which === 2) {
                tabService.create({ url });
            }
        });
    };

    this.$postLink = () => {
        // Any real text input (incl. IME, autocorrect, drag & drop) counts as user change
        const el = $element.find('input')[0];
        if (el) {
            el.addEventListener('input', () => {
                changedInputFlag = true;
            });
        }
    };

    this.$onInit = () => {
        watchService.addWatchedProperty({
            obj: self,
            propName: 'query',
            initialValue: '',
            onChange: onQueryChange
        });
    };
}

module.exports = {
    template: `
        <form class="search-form" name="searchForm" ng-class="{'form-shadow': vm.formInfo.focused, 'focused': vm.formInfo.focused}">
            <select class="search-engine" title="Поисковая система" ng-if="vm.engines().length > 1"
                    ng-click="$event.stopPropagation()" ng-model="vm.engineKeyword"
                    ng-options="e.keyword as e.name for e in vm.engines()"
                    ng-change="vm.selectEngine()"></select>
            <div class="search-input-wrapper">
                <input class="search-input" id="q" name="q" type="search" autocomplete="off"
                       mutable-placeholder="focused ? '' : 'Поиск в ' + vm.engine().name"
                       ng-model="vm.query"
                       custom-paste
                       press-enter
                       ng-model-options="{ updateOn: 'default changeEmpty customPaste enter', debounce: { default: 200, changeEmpty: 0, customPaste: 0, enter: 0 } }"
                       ng-trim="false"
                       ng-keydown="vm.handleInputKeyDown($event)"
                       ng-click="vm.handleInputClick($event)"
                       ng-focus="vm.handleInputFocus($event)"
                       ng-paste="vm.handleInputPaste($event)"
                       ng-blur="vm.handleInputBlur($event)">
                <span class="search-example" ng-if="vm.isEmptyQuery() && vm.hasExample()">
                    Например, <a class="search-example-link" ng-href="{{vm.example.link}}" ng-bind="vm.example.text" ng-click="vm.openExample($event)"></a>
                </span>
            </div>
            <button class="search-button" ng-click="vm.submitSelectedSuggest($event)">
                <span class="search-icon"></span>
            </button>
        </form>
    `,
    bindings: {
        suggests: '<',
        formInfo: '<',
        example: '<',
        refreshSuggests: '&',
        clearSuggests: '&',
        chooseSuggest: '&',
        changeFocus: '&',
        changeOverlay: '&',
        changeQuery: '&'
    },
    controller: SearchInput,
    controllerAs: 'vm'
};
},{}],
"47":[function(require,module,exports){
"use strict";

/*@ngInject*/
function SearchSuggests() {
    this.selectSuggest = index => {
        this.chooseSuggest({ index });
    };

    this.selectFavorite = (tile, data) => {
        this.chooseFavorite({ tile, data });
    };
}

module.exports = {
    template: `
        <div class="suggests-container">
            <div class="favorites-container" ng-if="vm.favorites.length > 0">
                <ul class="favorites" suggests-tile-layout="medium">
                    <tile-component
                        class="favorite-tile tile-item elastic medium"
                        ng-repeat="tile in vm.favorites"
                        tile="tile"
                        choose="vm.selectFavorite(tile, data)"
                        no-controls="true">
                    </tile-component>
                </ul>
            </div>
            <div ng-repeat="suggest in vm.suggests.getAllItems()" ng-switch="suggest.type" ng-hide="$index === 0">
                <site-suggest ng-switch-when="site" suggest="suggest" select="vm.selectSuggest($index)"></site-suggest>
                <suggest ng-switch-default suggest="suggest" select="vm.selectSuggest($index)"></suggest>
            </div>
        </div>
    `,
    bindings: {
        suggests: '<',
        favorites: '<',
        chooseSuggest: '&',
        chooseFavorite: '&'
    },
    controller: SearchSuggests,
    controllerAs: 'vm'
};
},{}],
"48":[function(require,module,exports){
"use strict";

/*@ngInject*/
function SiteSuggest() {

}

module.exports = {
    template: `
        <div class="suggest-item site-suggest selectable" ng-class="{'selected-suggest': vm.suggest.selected}" ng-click="vm.select()">
            <div class="site-suggest-info">
                <img class="site-suggest-favicon" ng-src="{{vm.suggest.favicon}}">
                <span class="site-suggest-title">{{vm.suggest.description}}</span>
            </div>
            <p class="site-suggest-url" ng-bind-html="vm.suggest.text | formatSuggest:vm.suggest.query:true"></p>
        </div>
    `,
    bindings: {
        suggest: '<',
        index: '<',
        select: '&'
    },
    controller: SiteSuggest,
    controllerAs: 'vm'
};
},{}],
"49":[function(require,module,exports){
"use strict";

/*@ngInject*/
Suggest.$inject = ["$scope", "$element", "$window"];
function Suggest($scope, $element, $window) {
    const el = $element[0];
    const off = $scope.$watch('vm.suggest.selected', (newValue, oldValue) => {
        if (newValue === true && newValue !== oldValue) {
            return this.index === 0 ? $window.scroll($window.scrollX, 0) : el.scrollIntoView(false);
        }
    });

    this.$onDestroy = () => {
        off();
    };
}

module.exports = {
    template: `
        <div class="suggest-item selectable" ng-class="{'selected-suggest': vm.suggest.selected}" ng-click="vm.select()">
            <span class="suggest-item-text" ng-bind-html="vm.suggest.text | formatSuggest:vm.suggest.query"></span>
        </div>
    `,
    bindings: {
        suggest: '<',
        index: '<',
        select: '&'
    },
    controller: Suggest,
    controllerAs: 'vm'
};
},{}],
"50":[function(require,module,exports){
"use strict";

PresetsSettings.$inject = ["presetsService", "presetsDialogService", "metricService"];
const presetsDialogOpeners = require('./../../../common/constants/presets-dialog-openers');

/*@ngInject*/
function PresetsSettings(presetsService, presetsDialogService, metricService) {
    let contentEl;

    const scrollToTop = () => {
        contentEl.scrollTop = 0;
    };

    this.ALL_CATEGORY = {
        name: 'all',
        text: 'Все'
    };

    this.chooseCategory = category => {
        this.activeCategory = category;
        scrollToTop();

        if (category.name === this.ALL_CATEGORY.name) {
            this.displayedPresets = presetsService.presets;
            return;
        }

        this.displayedPresets = presetsService.getPresetsByCategory(category.name);
    };

    this.choosePreset = preset => {
        presetsDialogService.open(preset.id, presetsDialogOpeners.COLLECTIONS);
    };

    this.handleCategoryClick = category => {
        metricService.send('collections_category_clicked', [category.name]);
        this.chooseCategory(category);
    };

    this.$onInit = () => {
        this.displayedPresets = presetsService.presets;
        this.categories = presetsService.categories;
        this.categories.unshift(this.ALL_CATEGORY);
        this.activeCategory = this.ALL_CATEGORY;

        presetsService.markPresetsVisited();
        contentEl = document.querySelector('.presets-settings-content');
    };

    this.$onDestroy = () => {

    };
}

module.exports = {
    template: `
        <div class="presets-settings settings-layout">
            <div class="presets-settings-left settings-left">
                <img src="img/settings/presets-description-icon.svg">
                <span class="presets-settings-title">Коллекции</span>
                <span class="presets-settings-description">
                    Коллекция — это тематическая подборка сайтов, посвященных играм или каким-либо событиям.
                    При установке коллекции на Пульт добавится экран со всеми ссылками этой коллекции.
                </span>
            </div>
            <div class="presets-settings-right settings-right">
                <settings-categories
                    categories="vm.categories"
                    active-category="vm.activeCategory"
                    choose-category="vm.handleCategoryClick(category)"
                >
                </settings-categories>
                <div class="presets-settings-content">
                    <div class="presets-previews">
                        <preset-preview
                            ng-repeat="preset in vm.displayedPresets track by preset.id"
                            ng-click="vm.choosePreset(preset)"
                            preset="preset"
                        >
                        </preset-preview>
                    </div>
                </div>
            </div>
        </div>
    `,
    bindings: { },
    controller: PresetsSettings,
    controllerAs: 'vm'
};
},{"./../../../common/constants/presets-dialog-openers":226}],
"51":[function(require,module,exports){
"use strict";

/*@ngInject*/
function SettingsCategories() {
    this.choose = category => {
        this.chooseCategory({ category });
    };

    this.$onInit = () => {

    };

    this.$onDestroy = () => {

    };
}

module.exports = {
    transclude: true,
    template: `
        <div class="settings-categories">
            <ul class="settings-categories-list">
                <li class="settings-category"
                    ng-repeat="category in vm.categories"
                    ng-class="{active: category === vm.activeCategory}"
                    ng-click="vm.choose(category)"
                    ng-bind="category.text"
                >
                </li>
            </ul>
            <div class="settings-additionals" ng-transclude></div>
        </div>
    `,
    bindings: {
        categories: '<',
        activeCategory: '<',
        chooseCategory: '&'
    },
    controller: SettingsCategories,
    controllerAs: 'vm'
};
},{}],
"52":[function(require,module,exports){
"use strict";

/*@ngInject*/
SettingsDialog.$inject = ["$scope", "$rootScope", "presetsService", "themesService", "metricService", "widgetSettingsService"];
function SettingsDialog($scope, $rootScope, presetsService, themesService, metricService, widgetSettingsService) {
    const tabs = [
        {
            name: 'backgrounds',
            label: 'Фоны',
            icon: 'img/settings/themes-icon.svg#themesIcon',
            className: 'themes-tab',
            haveUpdates: angular.noop
        },
        {
            name: 'collections',
            label: 'Коллекции',
            icon: 'img/settings/collections-icon.svg#collectionsIcon',
            className: 'collections-tab',
            haveUpdates: presetsService.haveUpdates
        },
        {
            name: 'widgets',
            label: 'Виджеты',
            icon: 'img/settings/widgets-icon.svg#widgetsIcon',
            className: 'widgets-tab',
            haveUpdates: angular.noop
        },
        {
            name: 'appearance',
            label: 'Оформление',
            icon: 'img/settings/appearance-icon.svg#appearanceIcon',
            className: 'appearance-tab',
            haveUpdates: angular.noop
        },
        {
            name: 'modes',
            label: 'Режимы',
            icon: 'img/settings/modes-icon.svg#modesIcon',
            className: 'modes-tab',
            haveUpdates: angular.noop
        }
    ];

    this.closeSettings = () => {
        $scope.$parent.closeThisDialog(); //ngDialog method
    };

    this.onContentClick = event => {
        $rootScope.$emit('dialog:click');
    };

    this.tabChanged = index => {
        this.selectedTab = index;
        return metricService.send('settings', [ this.tabs[this.selectedTab].name ]);
    };

    this.$onInit = () => {
        this.tabs = [ tabs[0] ];

        // show collections tab only if there is something to show
        if (presetsService.presets.length > 0) {
            this.tabs.push(tabs[1]);
        }

        this.tabs.push(tabs[2]); // weather & currency widgets
        this.tabs.push(tabs[3]); // theme

        const initialTab = widgetSettingsService.takeInitialTab();
        const initialIndex = this.tabs.findIndex(tab => tab.name === initialTab);
        this.selectedTab = initialIndex === -1 ? 0 : initialIndex;

        return metricService.send('settings', [ this.tabs[this.selectedTab].name ]);
    };
}

module.exports = {
    template: `
        <div class="settings-content dialog-content" ng-click="vm.onContentClick($event)">
            <div class="settings-header">
                <span class="settings-header-title">Настройки Пульта</span>
                <settings-tab-bar
                    ng-if="vm.tabs.length > 1"
                    tabs="vm.tabs"
                    default-tab="vm.selectedTab"
                    on-change="vm.tabChanged(index)"
                ></settings-tab-bar>
                <div class="settings-close-block">
                    <close-icon class="settings-close-button dialog-close-button" ng-click="vm.closeSettings()"></close-icon>
                </div>
            </div>
            <div class="settings-pages">
                <themes-settings ng-if="vm.tabs[vm.selectedTab].name === 'backgrounds'"></themes-settings>
                <presets-settings ng-if="vm.tabs[vm.selectedTab].name === 'collections'"></presets-settings>
                <widgets-settings ng-if="vm.tabs[vm.selectedTab].name === 'widgets'"></widgets-settings>
                <appearance-settings ng-if="vm.tabs[vm.selectedTab].name === 'appearance'"></appearance-settings>
                <!--<tiles-settings ng-if="vm.selectedTab === 2"></tiles-settings>-->
            </div>
        </div>
    `,
    bindings: { },
    controller: SettingsDialog,
    controllerAs: 'vm'
};
},{}],
"53":[function(require,module,exports){
"use strict";

/*@ngInject*/
ThemesSettings.$inject = ["$scope", "$rootScope", "$timeout", "themesService", "watchService", "themesUploadService", "messagingService", "metricService"];
function ThemesSettings($scope, $rootScope, $timeout, themesService, watchService,
                        themesUploadService, messagingService, metricService) {
    const self = this;
    let contentEl;

    const updateActiveTheme = () => {
        this.activeTheme = themesService.isRandom() ? undefined : themesService.activeTheme;
    };

    const scrollToTop = () => {
        contentEl.scrollTop = 0;
    };

    this.customCategories = {
        ALL_CATEGORY: {
            name: 'all',
            text: 'Все'
        },
        LOADED_CATEGORY: {
            name: 'loaded',
            text: 'Загруженные'
        },
        AUTHORS_CATEGORY: {
            name: 'authors',
            text: 'Информация об авторах'
        }
    };

    this.onUpload = uploadDataArr => {
        if (Array.isArray(uploadDataArr) && uploadDataArr.length > 0) {
            this.chooseCategory(this.customCategories.LOADED_CATEGORY);
            themesUploadService.addThemes(uploadDataArr).then(result => {
                const error = result.error;
                if (error.isError) {
                    this.error = {
                        isError: true,
                        message: error.message
                    };
                }
            });
        }
    };

    this.chooseTheme = theme => {
        themesService.activeTheme = theme;
        updateActiveTheme();
    };

    this.removeTheme = theme => {
        return messagingService.send({ type: 'remove_theme', themeName: theme.name });
    };

    this.chooseCategory = (category, noScroll) => {
        this.activeCategory = category;

        if (!noScroll) {
            scrollToTop();
        }

        if (category.name === this.customCategories.ALL_CATEGORY.name) {
            this.displayedThemes = themesService.themes;
            return;
        }

        if (category.name === this.customCategories.LOADED_CATEGORY.name) {
            this.displayedThemes = themesService.loadedThemes;
            return;
        }

        if (category.name === this.customCategories.AUTHORS_CATEGORY.name) {
            this.displayedThemes = [];
            return;
        }

        this.displayedThemes = themesService.getThemesByCategory(category);
    };

    this.disableThemes = () => {
        themesService.disableThemes();
        updateActiveTheme();
    };

    this.randomizeThemes = () => {
        themesService.randomizeThemes();
        updateActiveTheme();
    };

    this.toggleRandom = () => {
        if (this.isRandom()) {
            this.chooseTheme(themesService.activeTheme);
        } else {
            this.randomizeThemes();
        }
    };

    this.isRandom = () => {
        return themesService.isRandom();
    };

    this.hasDisplayedThemes = () => {
        return this.displayedThemes.length > 0;
    };

    this.isAllCategory = () => {
        return this.activeCategory === this.customCategories.ALL_CATEGORY;
    };

    this.isLoadedCategory = () => {
        return this.activeCategory === this.customCategories.LOADED_CATEGORY;
    };

    this.isAuthorsCategory = () => {
        return this.activeCategory === this.customCategories.AUTHORS_CATEGORY;
    };

    this.isEmptyLoaded = () => {
        return !this.hasDisplayedThemes() && this.isLoadedCategory();
    };

    this.clearError = () => {
        this.error.isError = false;
    };

    this.handleErrorClick = event => {
        event.stopPropagation();
    };

    this.handleThemeClick = theme => {
        metricService.send('theme_click', [theme.name]);
        this.chooseTheme(theme);
    };

    this.handleCategoryClick = category => {
        metricService.send('themes_category_clicked', [category.name]);
        this.chooseCategory(category);
    };

    watchService.addWatchedProperty({
        obj: self,
        propName: 'uploadData',
        initialValue: null,
        onChange: self.onUpload
    });

    const offThemeChanged = $rootScope.$on('theme:changed', () => {
        this.chooseCategory(this.activeCategory, true); // update themes for current category if themes changed
        updateActiveTheme();
    });

    const offDialogClick = $rootScope.$on('dialog:click', () => {
        this.clearError();
    });

    this.$onInit = () => {
        this.displayedThemes = themesService.themes;
        this.oneThemeAuthors = themesService.authors.filter(author => author.themes.length === 1);
        this.manyThemesAuthors = themesService.authors.filter(author => author.themes.length > 1);

        this.categories = themesService.categories.slice();
        this.categories.unshift(this.customCategories.ALL_CATEGORY);
        this.categories.push(this.customCategories.LOADED_CATEGORY);
        this.activeCategory = this.customCategories.ALL_CATEGORY;

        this.error = {
            isError: false,
            message: ''
        };

        updateActiveTheme();
        contentEl = document.querySelector('.themes-content');
    };

    this.$onDestroy = () => {
        offThemeChanged();
        offDialogClick();
    };
}

module.exports = {
    template: `
        <div class="themes-settings settings-layout">

            <div class="themes-buttons settings-left">
                <label for="uploadTheme" class="themes-button themes-upload-button" file-drop-zone on-drop="vm.onUpload(data)">
                    <img class="themes-button-icon" src="img/themes/upload.svg">
                    <span class="themes-button-title">Собственный фон</span>
                    <span class="themes-button-description">Загрузите картинку, которая вам нравится</span>
                    <span class="themes-button-action">Загрузить</span>
                    <input id="uploadTheme" type="file" fileread="vm.uploadData" multiple accept="image/jpeg,image/png,image/gif">
                </label>
                <button class="themes-button" ng-click="vm.toggleRandom()" ng-class="{ active: vm.isRandom() }">
                    <img class="themes-button-icon" src="img/themes/shuffle.svg">
                    <span class="themes-button-title">Случайный порядок</span>
                    <span class="themes-button-description">Новый фон при каждом открытии пульта</span>
                    <span class="themes-button-action" ng-bind="vm.isRandom() ? 'Выключить' : 'Включить'"></span>
                </button>
            </div>

            <div class="themes-right settings-right" ng-class="{ 'with-error': vm.error.isError }">
                <div class="themes-error ng-hide" ng-show="vm.error.isError">
                    <div class="themes-error-container" ng-click="vm.handleErrorClick($event)">
                        <img class="themes-error-icon" src="img/themes/error.svg">
                        <span class="themes-error-message" ng-bind="vm.error.message"></span>
                        <button class="cross-button themes-error-close" ng-click="vm.clearError()"></button>
                    </div>
                </div>
                <div class="themes-right-content">
                    <settings-categories
                        categories="vm.categories"
                        active-category="vm.activeCategory"
                        choose-category="vm.handleCategoryClick(category)"
                    >
                        <div class="authors-category"
                            ng-class="{active: vm.isAuthorsCategory()}"
                            ng-click="vm.handleCategoryClick(vm.customCategories.AUTHORS_CATEGORY)"
                            ng-if="!vm.isLoadedCategory() && (vm.oneThemeAuthors.length + vm.manyThemesAuthors.length) > 0"
                        >
                            <img class="authors-category-icon" src="img/themes/authors-info.svg">
                            <span class="authors-category-text">Информация об&nbsp;авторах</span>
                        </div>
                    </settings-categories>

                    <div class="themes-content" ng-class="{ 'empty-loaded': vm.isEmptyLoaded() }">

                        <div class="themes-container" ng-if="vm.hasDisplayedThemes()">
                            <theme-preview
                                ng-click="vm.disableThemes()"
                                ng-if="vm.isAllCategory()"
                                theme-classes="['theme-action no-theme-action', { active: !vm.activeTheme && !vm.isRandom() }]"
                            >
                                <span class="theme-action-title">без фона</span>
                            </theme-preview>
                            <theme-preview
                                ng-repeat="theme in vm.displayedThemes track by theme.name"
                                ng-click="vm.handleThemeClick(theme)"
                                theme-classes="{active: theme.name === vm.activeTheme.name, loaded: vm.isLoadedCategory()}"
                                theme-image="{{theme.previewImage}}"
                                theme-color="{{theme.bgColor}}"
                            >
                                <tile-controls
                                    class="theme-controls light"
                                    ng-if="theme.own"
                                    close="vm.removeTheme(theme)"
                                >
                                </tile-controls>
                            </theme-preview>
                            <theme-preview
                                ng-if="vm.isLoadedCategory()"
                                theme-classes="'theme-action upload-theme-action'"
                            >
                                <label for="uploadTheme">
                                    <img class="theme-action-icon" src="img/themes/upload.svg">
                                    <span class="theme-action-title">загрузить</span>
                                </label>
                            </theme-preview>
                        </div>

                        <div class="empty-loaded-category" ng-if="vm.isEmptyLoaded()">
                            <img class="empty-loaded-icon" src="img/themes/loaded-empty.png">
                            <span class="empty-loaded-title">Всё еще не загрузили<br>ни одного фона?</span>
                            <span class="empty-loaded-description">
                                Загрузите ваше любимое изображение<br>в качестве фона для Пульта.
                            </span>
                            <label for="uploadTheme" class="empty-loaded-action action-button primary-button">
                                <img class="empty-loaded-action-icon" src="img/themes/upload.svg">
                                <span class="empty-loaded-action-text">Загрузить</span>
                            </button>
                        </div>

                        <div class="authors-content" ng-if="vm.isAuthorsCategory()">
                            <div class="authors-block one-theme-authors">
                                <author-block ng-repeat="author in vm.oneThemeAuthors" author="author"></author-block>
                            </div>
                            <div class="authors-block many-themes-authors">
                                <author-block ng-repeat="author in vm.manyThemesAuthors" author="author"></author-block>
                            </div>
                        </div>

                    </div>
                </div>
            </div>

        </div>
    `,
    bindings: { },
    controller: ThemesSettings,
    controllerAs: 'vm'
};
},{}],
"54":[function(require,module,exports){
"use strict";

/*@ngInject*/
TilesSettings.$inject = ["boardsService", "boardsSettingsService", "metricService"];
function TilesSettings(boardsService, boardsSettingsService, metricService) {
    const setActiveModeName = () => {
        this.activeModeName = boardsSettingsService.currentMode;
    };

    this.chooseMode = modeName => {
        boardsSettingsService.setMode(modeName);
        boardsService.boardsList.recalculateBoards();
        boardsService.sync();

        setActiveModeName();
    };

    this.$onInit = () => {
        this.modes = boardsSettingsService.modesList;
        setActiveModeName();
    };

    this.$onDestroy = () => {

    };
}

module.exports = {
    template: `
        <div class="tiles-settings">
            <div class="tiles-settings-block left">
                <span class="tiles-settings-title">Размер кнопок</span>
                <span class="tiles-settings-description">Изменяя размер кнопок, вы можете изменить количество сайтов, отображаемое на одном экране.</span>
                <ul class="tiles-modes">
                    <li class="tile-mode"
                        ng-repeat="mode in vm.modes"
                        ng-click="vm.chooseMode(mode.name)"
                        ng-class="{ active: mode.name === vm.activeModeName }"
                    >
                        <div class="tile-mode-image" ng-style="{ backgroundImage: (mode.image | bgImage) }"></div>
                        <span class="tile-mode-name" ng-bind="::mode.title"></span>
                    </li>
                </ul>
            </div>
            <div class="tiles-settings-block right">
                <img src="img/tiles-settings/mode-switch.gif">
            </div>
        </div>
    `,
    bindings: { },
    controller: TilesSettings,
    controllerAs: 'vm'
};
},{}],
"55":[function(require,module,exports){
"use strict";

/*@ngInject*/
GridList.$inject = ["$scope"];
function GridList($scope) {

}

module.exports = {
    template: `
        <ul class="showcase-row-tiles recommendations-container" suggests-tile-layout="small">
            <li ng-repeat="tile in vm.tiles track by tile.id" class="tile-item showcase-tile-item small">
                <selectable-tile data="{ tile: tile, category: vm.category }"></selectable-tile>
            </li>
        </ul>
    `,
    bindings: {
        tiles: '<',
        category: '@',
        onToggleSelection: '&'
    },
    controller: GridList,
    controllerAs: 'vm'
};

},{}],
"56":[function(require,module,exports){
"use strict";

/*@ngInject*/
PaginatedList.$inject = ["$scope"];
function PaginatedList($scope) {
    const vm = this;

    let currentItems = [];
    let total = 0;
    let offset = 0;
    let pageSize = 8;
    let currentIndex = 0;

    const update = () => {
        if (!vm.tiles) {
            return;
        }

        currentItems = vm.tiles.slice(offset, offset + pageSize);

        total = vm.tiles.length;

        const n = currentItems.length;

        if (currentIndex > n - 1) {
            currentIndex = n - 1;
        }
    };

    // API
    vm.prev = () => {
        if (currentIndex > 0) {
            currentIndex--;
        } else if (this.hasPrev()) {
            offset--;
            currentIndex = 0;
        }

        update();
    };

    vm.next = () => {
        let correctPageSize = (total < pageSize) ? total : pageSize; // If page size is greater than total

        if (currentIndex < correctPageSize - 1) {
            currentIndex++;
        } else if (this.hasNext()) {
            offset++;
            currentIndex = pageSize - 1;
        }

        update();
    };

    vm.prevPage = () => {
        if (offset < pageSize) {
            offset = 0;
        } else {
            offset -= pageSize;
        }

        update();
    };

    vm.nextPage = () => {
        let nextOffset = offset + pageSize;

        if (total - nextOffset < pageSize) {
            offset = total - pageSize;
        } else {
            offset = nextOffset;
        }

        update();
    };

    vm.hasPrev = () => {
        return offset > 0;
    };

    vm.hasNext = () => {
        return (offset + pageSize) < total;
    };

    vm.currentItems = () => {
        return currentItems;
    };

    vm.currentIndex = () => {
        return currentIndex;
    };

    vm.$onChanges = changes => {
        total = Array.isArray(vm.tiles) ? vm.tiles.length : 0;
        offset = 0;
        currentIndex = 0;

        update();
    };
}

module.exports = {
    template: `
        <div class="recommendations" ng-keydown="vm.handleKeyDown($event)">
            <ul class="recommendations-container" suggests-tile-layout="small" ng-if="vm.currentItems().length">
                <li ng-repeat="tile in vm.currentItems() track by tile.id"
                    class="tile-item small recommendation-tile recommendations-repeat">

                     <selectable-tile data="{ tile: tile, category: vm.category }"></selectable-tile>
                </li>
            </ul>

            <button ng-if="vm.hasPrev()" class="recommendations-arrow arrow left-arrow" ng-click="vm.prevPage()" tabindex="-1"></button>
            <button ng-if="vm.hasNext()" class="recommendations-arrow arrow right-arrow" ng-click="vm.nextPage()" tabindex="-1"></button>
        </div>
    `,
    bindings: {
        tiles: '<',
        category: '@',
        onToggleSelection: '&',
        onScroll: '&',
        onBrowse: '&'
    },
    controller: PaginatedList,
    controllerAs: 'vm'
};
},{}],
"57":[function(require,module,exports){
"use strict";

module.exports = function(selectionManagerFactory) {
    class SelectableComponent {
        constructor() {
            this.__selectionManager = selectionManagerFactory.createInstance();
        }

        isSelected(tile) {
            return this.__selectionManager.has(tile);
        }

        handleSelection(selected, tile) {
            if (this.onToggleSelection) {
                if (selected) {
                    this.__selectionManager.add(tile);
                } else {
                    this.__selectionManager.remove(tile);
                }

                this.onToggleSelection({ tile: tile, selected: selected });
            }
        }
    }

    return SelectableComponent;
};
},{}],
"58":[function(require,module,exports){
"use strict";

/*@ngInject*/
SelectableTile.$inject = ["$scope", "selectionManager", "metricService"];
function SelectableTile($scope, selectionManager, metricService) {
    this.isSelected = () => {
        return selectionManager.has(this.tile.id);
    };

    this.handleClick = ($event) => {
        $event.preventDefault();
        $event.stopPropagation();

        const selected = !this.isSelected();

        if (selected) {
            selectionManager.add(this.tile.id, this.data);
        } else {
            selectionManager.remove(this.tile.id);
        }

        $scope.$emit('element:action');

        return metricService.send('showcase_tile_toggle', [ this.tile.url, selected, this.data.category ]);
    };

    this.$onInit = () => {
        this.tile = this.data.tile;
    };
}

module.exports = {
    transclude: true,
    template: `
        <div ng-click="vm.handleClick($event)" class="selectable-item">
            <tile-component tile="vm.tile" no-controls="true"></tile-component>
            <div ng-if="vm.isSelected()" class="selectable-item-overlay">
                <div class="selectable-item-overlay-check">
                    <checkmark></checkmark>
                </div>
            </div>
        </div>
    `,
    bindings: {
        data: '<'
    },
    controller: SelectableTile,
    controllerAs: 'vm'
};
},{}],
"59":[function(require,module,exports){
"use strict";

/*@ngInject*/
SelectedTilesPanel.$inject = ["$element", "selectionManager", "metricService"];
function SelectedTilesPanel($element, selectionManager, metricService) {
    let selectedTilesEl = null;

    this.$onInit = () => {
        this.contentHeight = 0;
    };

    this.$onChanges = changes => {
        this.contentHeight = selectedTilesEl ? selectedTilesEl.getBoundingClientRect().height : 0;
        this.tiles = selectionManager.items.map(item => item.tile);
    };

    this.$postLink = () => {
        selectedTilesEl = $element[0].querySelector('.selected-tiles');
    };

    this.remove = tile => {
        const data = selectionManager.getItem(tile.id);
        selectionManager.remove(tile.id);

        return metricService.send('showcase_tile_toggle', [ tile.url, false, data.category ]);
    };
}

module.exports =  {
    template: `
        <div class="selected-tiles-container">
            <div class="selected-tiles">
                <div class="selected-tiles-content">
                    <ul class="selected-tiles-items">
                        <li class="selected-tile-item"
                            ng-click="vm.remove(tile)"
                            ng-repeat="tile in vm.tiles track by tile.id"
                        >
                            <tile-component
                                class="tile-item special-size"
                                tile="tile"
                                no-controls="true"
                            >
                            </tile-component>
                            <div class="selected-tile-overlay">
                                <close-icon class="selected-tile-close"></close-icon>
                            </div>
                        </li>
                    </ul>

                    <div class="selected-tiles-controls">
                        <button ng-click="vm.onCancel()" type="button" class="link-btn">Отменить</button>
                        <button ng-click="vm.onConfirm()" type="button" class="action-button primary-button">Добавить</button>
                    </div>
                </div>
            </div>
            <div class="selected-tiles-placeholder" ng-style="{ height: vm.contentHeight + 'px' }"></div>
        </div>
    `,
    bindings: {
        tilesCount: '<',
        onConfirm: '&',
        onCancel: '&',
        onRemove: '&'
    },
    controller: SelectedTilesPanel,
    controllerAs: 'vm'
};
},{}],
"60":[function(require,module,exports){
"use strict";

/*@ngInject*/
function ShowcaseRow() {
    const vm = this;

    const getTilesPerRow = s => s === 'small' ? 8 : 4;

    let displayedRows = 1;

    vm.expand = () => {
        vm.expanded = true;
    };

    vm.getTilesCountBySize = () => {
        if (!vm.tiles || vm.tiles.length === 0) {
            return [];
        }

        return vm.tiles.slice(0, getTilesPerRow(vm.tileSize) * displayedRows);
    };

    vm.hasMore = () => {
        if (!vm.tiles) {
            return false;
        }

        return (displayedRows * getTilesPerRow(vm.tileSize)) < vm.tiles.length;
    };

    vm.showMore = () => displayedRows += 1;

    vm.isEmpty = () => {
        return !vm.tiles || vm.tiles.length === 0;
    };

    vm.handleNavigation = (tile, data) => {
        if (vm.onNavigate) {
            vm.onNavigate({ tile, data });
        }
    };
}

module.exports = {
    template: `
        <div class="showcase-row" ng-hide="vm.isEmpty()">
            <header class="showcase-row-header">{{::vm.title}}</header>
            <ul class="showcase-row-tiles recommendations-container" suggests-tile-layout="{{::vm.tileSize}}">
                <li ng-repeat="tile in vm.getTilesCountBySize() track by tile.id"
                    ng-class="{ small: vm.tileSize === 'small', medium: vm.tileSize === 'medium', large: vm.tileSize === 'large' }"
                    class="tile-item showcase-tile-item">

                    <tile-component ng-if="vm.navigate == 'true'" tile="tile" no-controls="true" choose="vm.handleNavigation(tile, data)"></tile-component>

                    <selectable-tile ng-if="vm.navigate != 'true'" data="{ tile: tile, category: vm.category }"></selectable-tile>
                </li>
            </ul>
            <div class="showcase-row-more" ng-if="vm.hasMore()">
                <button class="action-button primary-button more-btn" ng-click="vm.showMore()" type="button">Ещё</button>
            </div>
        </div>
    `,
    bindings: {
        navigate: '@', // true|false
        title: '@',
        tileSize: '@', // small|medium|large
        category: '@',
        tiles: '<',
        onNavigate: '&',
        onToggleSelection: '&'
    },
    controller: ShowcaseRow,
    controllerAs: 'vm'
};
},{}],
"61":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$timeout", function($timeout) {

    /*@ngInject*/
    Countdown.$inject = ["$scope", "$element", "$timeout"];
    function Countdown($scope, $element, $timeout) {
        const setData = () => {
            this.data = {
                current: this.currentData,
                next: this.nextData
            };
        };

        const ANIMATION_DURATION = 1000;

        setData();

        $scope.$watch(() => this.currentData, (newValue, oldValue) => {
            if (oldValue === undefined && newValue !== undefined) {
                setData();
                return;
            }

            if (newValue !== this.data.current && newValue !== oldValue) {
                if (newValue !== this.data.next) {
                    this.data.next = newValue;
                }
                $element.addClass('flip');

                $timeout(() => {
                    setData();
                    $element.removeClass('flip');
                }, ANIMATION_DURATION);
            } else {
                setData();
            }
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="countdown-item {{::countdown.countdownType}}">
                <div class="countdown-face">
                    <div class="countdown-content">
                        <span class="countdown-value" ng-bind="countdown.data.current"></span>
                        <span class="countdown-unit" ng-bind="countdown.data.current | formatCountdown : countdown.countdownType"></span>
                    </div>
                </div>
                <div class="countdown-front">
                    <div class="countdown-up">
                        <div class="countdown-content">
                            <span class="countdown-value" ng-bind="countdown.data.current"></span>
                            <span class="countdown-unit" ng-bind="countdown.data.current | formatCountdown : countdown.countdownType"></span>
                        </div>
                    </div>
                    <div class="countdown-down">
                        <div class="countdown-content">
                            <span class="countdown-value" ng-bind="countdown.data.next"></span>
                            <span class="countdown-unit" ng-bind="countdown.data.next | formatCountdown : countdown.countdownType"></span>
                        </div>
                    </div>
                </div>
                <div class="countdown-back">
                    <div class="countdown-up">
                        <div class="countdown-content">
                            <span class="countdown-value" ng-bind="countdown.data.next"></span>
                            <span class="countdown-unit" ng-bind="countdown.data.next | formatCountdown : countdown.countdownType"></span>
                        </div>
                    </div>
                    <div class="countdown-down">
                        <div class="countdown-content">
                            <span class="countdown-value" ng-bind="countdown.data.current"></span>
                            <span class="countdown-unit" ng-bind="countdown.data.current | formatCountdown : countdown.countdownType"></span>
                        </div>
                    </div>
                </div>
            </div>
        `,
        scope: {
            currentData: '=',
            nextData: '=',
            countdownType: '@'
        },
        controller: Countdown,
        controllerAs: 'countdown',
        bindToController: true
    };
}];

},{}],
"62":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    IframeTile.$inject = ["$sce", "$timeout"];
    function IframeTile($sce, $timeout) {

        const IFRAME_LOADING_TIMEOUT = 500;

        const init = () => {
            $timeout(() => {
                this.loading = false;
                this.url = $sce.trustAsResourceUrl(this.data.url);
            }, IFRAME_LOADING_TIMEOUT);
        };

        this.loading = true;
        this.ntpContext = true;

        this.switchCursorContext = () => {
            this.ntpContext = !this.ntpContext;
        };

        this.handleClick = $event => {
            $event.preventDefault();

            if (this.canChoose) {
                const data = {
                    event: $event,
                    color: 'rgba(0, 0, 0, .6)'
                };

                this.choose({tile: this.data, data});
            }
        };

        init();
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="tile-component iframe-tile animated-tile">
                <a class="tile-link" ng-href="{{vm.url}}" ng-click="vm.handleClick($event)">
                    <div class="tile-content light">
                        <div class="spinner" ng-if="vm.loading"></div>

                        <div class="iframe-overlay" ng-if="vm.ntpContext"></div>

                        <iframe class="iframe-content" ng-src="{{vm.url}}" ng-if="!vm.loading" webkitallowfullscreen allowfullscreen></iframe>
                        <tile-controls class="light"
                                       ng-if="!vm.noControls"
                                       close="vm.remove(data)"
                                       with-settings="true"
                                       open-settings="vm.switchCursorContext()"></tile-controls>
                    </div>
                </a>
            </div>
        `,
        scope: {
            data: '=',
            noControls: '=',
            canChoose: '=',
            choose: '&',
            remove: '&'
        },
        controller: IframeTile,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"63":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    Fireworks.$inject = ["$scope", "$element", "$timeout"];
    function Fireworks($scope, $element, $timeout) {

        const el = $element[0];
        const fireworksIframe = el.querySelector('iframe');
        const DELAY_BEFORE_SHOWING_LOADING_SPINNER = 300;

        const timeoutId = $timeout(() => {
            this.loading = true;
        }, DELAY_BEFORE_SHOWING_LOADING_SPINNER);

        const handleIframeLoad = () => {
            $scope.$apply(() => {
                this.loading = false;
                $timeout.cancel(timeoutId);
            });
        };

        fireworksIframe.addEventListener('load', handleIframeLoad);

        $scope.$on('$destroy', () => {
            fireworksIframe.removeEventListener('load', handleIframeLoad);
            $timeout.cancel(timeoutId);
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="new-year-fireworks special-animate">
                <div class="spinner" ng-if="fireworks.loading">
                    <div class="bounce1"></div>
                    <div class="bounce2"></div>
                    <div class="bounce3"></div>
                </div>
                
                <div class="dialog-close" ng-click="fireworks.disable()"></div>
                <span class="copyright">&copy; 2015 by Jack Rugile (
                    <a href="http://codepen.io/jackrugile/pen/acAgx">http://codepen.io/jackrugile/pen/acAgx</a> )</span>
            </div>
        `,
        scope: {
            disable: '&'
        },
        controller: Fireworks,
        controllerAs: 'fireworks',
        bindToController: true
    };
};

},{}],
"64":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    NewYearTile.$inject = ["$scope", "$interval", "specialService"];
    function NewYearTile($scope, $interval, specialService) {
        const msInDay = 1000 * 3600 * 24;
        const msInHour = 1000 * 3600;
        const msInMinute = 1000 * 60;

        const getCountdown = time => {
            const currentTime = time || Date.now();
            const currentYear = new Date(currentTime).getFullYear();
            const newYearTime = new Date(currentYear + 1, 0, 1).getTime();
            const timeBeforeNewYear = newYearTime - currentTime;
            const daysBeforeNewYear = Math.floor(timeBeforeNewYear / msInDay);
            const hoursBeforeNewYear = Math.floor((timeBeforeNewYear - (daysBeforeNewYear * msInDay)) / msInHour);
            const minutesBeforeNewYear = Math.floor((timeBeforeNewYear - (daysBeforeNewYear * msInDay + hoursBeforeNewYear * msInHour)) / msInMinute);

            return {
                days: daysBeforeNewYear,
                hours: hoursBeforeNewYear,
                minutes: minutesBeforeNewYear
            };
        };

        const updateCountdown = () => {
            const now = Date.now();
            const nowObj = new Date(now);
            const newYearPeriod = nowObj.getMonth() === 0 && nowObj.getDate() < 15;

            if (newYearPeriod) {
                this.newYearMode = true;
                this.yearNumber = nowObj.getFullYear();
            } else {
                this.newYearMode = false;
                this.countdown = {
                    current: getCountdown(now),
                    next: getCountdown(now + msInMinute)
                };
            }
        };

        const countdownRefresh = 10000;
        const countdownInterval = $interval(updateCountdown, countdownRefresh);

        this.enableFireworks = () => {
            specialService.enableFireworks();
        };

        this.handleClick = $event => {
            $event.preventDefault();

            if (this.canChoose) {
                const data = {
                    event: $event,
                    color: 'rgba(0, 0, 0, .6)'
                };

                this.choose({tile: this.data, data: data});
            } else {
                this.enableFireworks();
            }
        };

        $scope.$on('$destroy', () => {
            $interval.cancel(countdownInterval);
        });

        updateCountdown();
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="tile-component new-year-tile animated-tile">
                <a class="tile-link" href="#" ng-click="vm.handleClick($event)">
                    <div class="tile-content light">
                        <div class="tile-layout new-year-layout">
                            <div class="countdown-area" ng-if="!vm.newYearMode">
                                <span class="countdown-title full">до нового года осталось</span>
                                <span class="countdown-title short">до нового года</span>
                                <div class="countdown">
                                    <countdown-item current-data="vm.countdown.current.days"
                                                    next-data="vm.countdown.next.days"
                                                    countdown-type="days">
                                    </countdown-item>

                                    <countdown-item current-data="vm.countdown.current.hours"
                                                    next-data="vm.countdown.next.hours"
                                                    countdown-type="hours">
                                    </countdown-item>

                                    <countdown-item current-data="vm.countdown.current.minutes"
                                                    next-data="vm.countdown.next.minutes"
                                                    countdown-type="minutes">
                                    </countdown-item>
                                </div>
                            </div>
                            <div class="new-year-area" ng-if="vm.newYearMode">
                                <span class="new-year-title full">С новым<br>{{vm.yearNumber}} годом!!!</span>
                                <span class="new-year-title short">С новым<br>годом!!!</span>
                            </div>
                            <div class="tile-title-container">
                                <span class="tile-title">{{::vm.data.title}}</span>
                            </div>
                        </div>

                        <tile-controls class="dark" ng-if="!vm.noControls" close="vm.remove(data)"></tile-controls>
                    </div>
                </a>
            </div>
        `,
        scope: {
            data: '=',
            noControls: '=',
            canChoose: '=',
            choose: '&',
            remove: '&'
        },
        controller: NewYearTile,
        controllerAs: 'vm',
        bindToController: true
    };
};

},{}],
"65":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    SpecialContainer.$inject = ["specialService"];
    function SpecialContainer(specialService) {
        this.isFireworksEnabled = () => {
            return specialService.fireworksEnabled;
        };

        this.disableFireworks = () => {
            return specialService.disableFireworks();
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div>
                <new-year-fireworks ng-if="specialContainer.isFireworksEnabled()" disable="specialContainer.disableFireworks()"></new-year-fireworks>
            </div>
        `,
        scope: { },
        controller: SpecialContainer,
        controllerAs: 'specialContainer',
        bindToController: true
    };
};

},{}],
"66":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    SpecialTile.$inject = ["$attrs"];
    function SpecialTile($attrs) {
        this.canBeChosen = $attrs.choose !== undefined;

        this.chooseTile = (tile, data) => {
            this.choose({ tile, data });
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div ng-switch="specialTile.tile.type" class="special-tile">
                <new-year-tile ng-switch-when="new-year"
                    data="specialTile.tile"
                    remove="specialTile.remove(tile)"
                    choose="specialTile.chooseTile(tile, data)"
                    no-controls="specialTile.noControls"
                    can-choose="specialTile.canBeChosen">
                </new-year-tile>
                <iframe-tile ng-switch-when="iframe"
                    data="specialTile.tile"
                    remove="specialTile.remove(tile)"
                    choose="specialTile.chooseTile(tile, data)"
                    no-controls="specialTile.noControls"
                    can-choose="specialTile.canBeChosen">
                </iframe-tile>
            </div>
        `,
        scope: {
            tile: '=',
            noControls: '=',
            choose: '&',
            remove: '&'
        },
        controller: SpecialTile,
        controllerAs: 'specialTile',
        bindToController: true
    };
};

},{}],
"67":[function(require,module,exports){
"use strict";

module.exports = {
    template: `
        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" class="checkmark" x="0" y="0" viewBox="0 0 16 16">
            <path d="M2,7 l5,5 l8,-8" />
        </svg>
    `
};
},{}],
"68":[function(require,module,exports){
"use strict";

module.exports = {
    template: `
        <svg class="close-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15">
            <path d="M14.992,13.095 L13.086,15.011 L7.518,9.415 L1.950,15.011 L0.007,13.058 L5.575,7.463 L0.081,1.942 L1.987,0.026 L7.481,5.547 L13.012,-0.011 L14.955,1.942 L9.424,7.500 L14.992,13.095 Z"/>
        </svg>
    `
};
},{}],
"69":[function(require,module,exports){
"use strict";

module.exports =  function() {
    return {
        restrict: 'E',
        replace: true,
        template: `
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
              <defs>
                <style>
                  .cls-1 {
                    fill: none;
                    stroke: #000;
                    stroke-linecap: round;
                    stroke-width: 2px;
                    fill-rule: evenodd;
                  }
                </style>
              </defs>
              <path class="cls-1" d="M15,8A7,7,0,1,1,8,1"/>
            </svg>
        `
    };
};
},{}],
"70":[function(require,module,exports){
"use strict";

/*@ngInject*/
function SvgContainer() {

}

module.exports = {
    restrict: 'E',
    template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
          <use xlink:href="" ng-href="{{ vm.image }}"></use>
        </svg>
    `,
    bindings: {
        image: '<'
    },
    controller: SvgContainer,
    controllerAs: 'vm'
};
},{}],
"71":[function(require,module,exports){
"use strict";

/*@ngInject*/
TabBar.$inject = ["$scope", "$element", "$timeout"];
function TabBar($scope, $element, $timeout) {
    let tabElements = [];
    let offFns = [];
    let el = null;
    let selectedMarkEl = null;

    const setSelectedStyle = () => {
        const tabEl = tabElements[this.selectedTab];
        const elRect = el.getBoundingClientRect();
        const tabElRect = tabEl.getBoundingClientRect();

        const width = tabElRect.width + 1; // 1px for overlapping tab border
        const left = tabElRect.left - elRect.left;

        selectedMarkEl.css({
            width: `${width}px`,
            left: `${left}px`
        });
    };

    this.isSelected = index => {
        return index === this.selectedTab;
    };

    this.handleTabClick = index => {
        if (index !== this.selectedTab) {
            this.selectedTab = index;
            this.onChange({ index });
            setSelectedStyle();
        }
    };

    this.$onInit = () => {
        this.selectedTab = this.defaultTab;

        const off = $scope.$on('resize', () => setSelectedStyle());
        offFns.push(off);
    };

    this.$postLink = () => {
        $timeout(() => {
            el = $element[0];
            tabElements = el.querySelectorAll('.settings-tab');
            selectedMarkEl = angular.element(el.querySelector('.tabbar-selected-mark'));
            setSelectedStyle();
        });
    };

    this.$onDestroy = () => {
        offFns.forEach(offFn => offFn());
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <ul class="settings-tabbar">
            <li class="settings-tab {{::tab.className}}"
                ng-repeat="tab in vm.tabs"
                ng-click="vm.handleTabClick($index)"
                ng-class="{ selected: vm.isSelected($index) }"
            >
                <svg-container class="tab-icon" image="tab.icon"></svg-container>
                <span class="tab-label" ng-class="{ 'have-updates': tab.haveUpdates() }">{{::tab.label}}</span>
            </li>
            <div class="tabbar-selected-mark" ng-style="vm.selectedStyle"></div>
        </ul>
    `,
    bindings: {
        tabs: '<',
        defaultTab: '<',
        onChange: '&'
    },
    controller: TabBar,
    controllerAs: 'vm'
};
},{}],
"72":[function(require,module,exports){
"use strict";

/*@ngInject*/
function Tab() {
    this.handleClick = () => {
        if (this.selected != 'true') {
            this.onClick({ index: this.index });
        }
    };
}

module.exports = {
    restrict: 'E',
    transclude: true,
    template: `
        <li class="tab" ng-class="{ 'selected': vm.selected == 'true' }" ng-click="vm.handleClick()">
            <ng-transclude></ng-transclude>
        </li>
    `,
    bindings: {
        index: '@',
        selected: '@',
        onClick: '&'
    },
    controller: Tab,
    controllerAs: 'vm'
};
},{}],
"73":[function(require,module,exports){
"use strict";

/*@ngInject*/
function TabBar() {
    this.isSelected = index => {
        return index === this.selectedTab;
    };

    this.handleTabClick = index => {
        if (index !== this.selectedTab) {
            this.selectedTab = index;
            this.onChange({ index });
        }
    };

    this.$onInit = () => {
        this.selectedTab = this.defaultTab;
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <ul class="tabbar">
            <li class="tab"
                ng-repeat="tab in vm.tabs"
                ng-click="vm.handleTabClick($index)"
                ng-class="{ selected: vm.isSelected($index) }"
            >
                <span class="tab-label">{{::tab.label}}</span>
                <span ng-if="::tab.hasCounter" class="tab-counter">{{::tab.counterValue}}</span>
            </li>
        </ul>
    `,
    bindings: {
        tabs: '<',
        defaultTab: '<',
        onChange: '&'
    },
    controller: TabBar,
    controllerAs: 'vm'
};
},{}],
"74":[function(require,module,exports){
"use strict";

/*@ngInject*/
AuthorBlock.$inject = ["themesService"];
function AuthorBlock(themesService) {

}

module.exports = {
    // TODO - change 'url({{ theme.previewImage }})' to (theme.previewImage | bgImage) after merge with 2.14
    template: `
        <div class="author-block">
            <span class="author-name" ng-bind="::vm.author.name"></span>
            <a ng-href="{{::vm.author.link}}" class="author-link" ng-bind="::vm.author.link | hostname"></a>
            <ul class="author-themes">
                <li class="author-theme"
                    ng-repeat="theme in vm.author.themes track by theme.name"
                    ng-style="{ backgroundImage: 'url({{ theme.previewImage }})' }"
                >
                </li>
            </ul>
        </div>
    `,
    controller: AuthorBlock,
    controllerAs: 'vm',
    bindings: {
        author: '<'
    }
};
},{}],
"75":[function(require,module,exports){
"use strict";

/*@ngInject*/
function ThemePreview() {
    this.bgStyle = () => {
        const style = { };

        if (this.themeImage && this.themeImage.length > 0) {
            style.backgroundImage = `url(${this.themeImage})`;
        }

        if (this.themeColor && this.themeColor.length > 0) {
            style.backgroundColor = this.themeColor;
        }

        return style;
    };
}

module.exports = {
    transclude: true,
    template: `
        <div class="theme" ng-class="vm.themeClasses">
            <div class="theme-outer-wrapper">
                <div class="theme-inner-wrapper">
                    <div class="theme-background" ng-style="vm.bgStyle()"></div>
                    <div class="theme-content">
                        <ng-transclude></ng-transclude>
                    </div>
                </div>
            </div>
        </div>
    `,
    bindings: {
        themeImage: '@',
        themeColor: '@',
        themeClasses: '<'
    },
    controller: ThemePreview,
    controllerAs: 'vm'
};
},{}],
"76":[function(require,module,exports){
"use strict";

/*@ngInject*/
Themes.$inject = ["$rootScope", "$q", "themesService"];
function Themes($rootScope, $q, themesService) {
    let isLoading = false;
    const loadThemes = first => {
        void 0;
        if (isLoading) {
            return $q.when(true);
        }

        isLoading = true;
        return themesService.load().then(() => {
            isLoading = false;
            if (first === true) {
                $rootScope.$broadcast('themes:loaded');
            }
        });
    };

    const offThemesUpdated = $rootScope.$on('background:themes-updated', loadThemes);
    const offThemeChanged = $rootScope.$on('background:preset-theme-applied', () => loadThemes(false));

    this.$onInit = () => {
        loadThemes(true);
    };

    this.$onDestroy = () => {
        offThemesUpdated();
        offThemeChanged();
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div></div>
    `,
    bindings: { },
    controller: Themes,
    controllerAs: 'vm'
};
},{}],
"77":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    ThemesOpenButton.$inject = ["$scope", "themesService"];
    function ThemesOpenButton($scope, themesService) {
        this.open = $event => {
            $event.stopPropagation();
            const isOpen = themesService.panelOpened;
            $scope.$emit('element:action');

            if (!isOpen) {
                themesService.openPanel();
            }
        };

        this.hasThemes = () => {
            return themesService.hasThemes;
        };
    }

    return {
        restrict: 'E',
        template: `
            <div class="themes-open-button" ng-if="hasThemes()">
                <span class="button-text" ng-click="open($event)">сменить фон</span>
            </div>
        `,
        scope: {

        },
        controller: ThemesOpenButton,
        controllerAs: 'themesOpenButton',
        bindToController: true
    };
};
},{}],
"78":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    ThemesPanel.$inject = ["$scope", "$rootScope", "$timeout", "themesService", "themesConfig", "ngDialog"];
    function ThemesPanel($scope, $rootScope, $timeout, themesService, themesConfig, ngDialog) {

        let page = 0;
        let config = themesConfig.getConfig();

        const updateActiveTheme = () => {
            this.activeTheme = themesService.isRandom() ? undefined : themesService.activeTheme;
        };

        const getItemsLength = () => {
            return this.themes.length + 2; //plus "authors" and "random" buttons
        };

        const shift = () => {
            config = themesConfig.getConfig();
            const visibleCount = config.themes.count;
            const leftShift = config.themes.width;

            if (page > getItemsLength() - visibleCount) {
                page = getItemsLength() - visibleCount;
            }

            this.position.left = -(leftShift+10)*page + 'px';
        };

        this.position = {
            left: 0
        };

        this.isOpened = () => {
            return themesService.panelOpened;
        };

        this.chooseTheme = theme => {
            themesService.activeTheme = theme;
            updateActiveTheme();
        };

        this.disableThemes = () => {
            themesService.disableThemes();
            updateActiveTheme();
        };

        this.randomizeThemes = () => {
            themesService.randomizeThemes();
            updateActiveTheme();
        };

        this.isRandom = () => {
            return themesService.isRandom();
        };

        this.handleThemesBlockClick = $event => {
            $event.stopPropagation();
        };

        this.openAuthors = () => {
            ngDialog.open({
                template: '<authors></authors>',
                plain: true,
                className: 'authors',
                appendTo: 'body'
            });
        };

        this.hasPrev = () => {
            return page > 0;
        };

        this.hasNext = () => {
            const visibleCount = config.themes.count;
            return page < getItemsLength() - visibleCount;
        };

        this.prev = () => {
            if (this.hasPrev()) {
                page--;
                shift();
            }
        };

        this.next = () => {
            if (this.hasNext()) {
                page++;
                shift();
            }
        };

        const offBodyClick = $scope.$on('body:click', () => {
            $scope.$applyAsync(themesService.closePanel);
        });

        const offElementClick = $rootScope.$on('element:action', () => {
            themesService.closePanel();
        });

        const offLeftArrow = $scope.$on('body:left-arrow', this.prev);
        const offRightArrow = $scope.$on('body:right-arrow', this.next);

        const offResize = $scope.$on('resize', function() {
            $timeout(shift);
        });

        $scope.$on('$destroy', () => {
            offBodyClick();
            offElementClick();
            offResize();
            offLeftArrow();
            offRightArrow();
        });

        updateActiveTheme();
    }

    return {
        restrict: 'E',
        template: `
            <div class="themes-footer" ng-click="vm.handleThemesBlockClick($event)">
                <div class="themes-layout">
                    <div class="theme-button no-theme-button" ng-click="vm.disableThemes()">
                        <span class="theme-button-title">без фона</span>
                    </div>
                    <div class="themes-list-container">
                        <div class="themes-list-viewport">
                                <ul class="themes-container" ng-style="vm.position">
                                    <li class="theme theme-button themes-list-button"
                                        ng-click="vm.randomizeThemes()"
                                        ng-class="{active: vm.isRandom()}">
                                        <div class="themes-random activatable">
                                            <div class="image-area">
                                                <img src="/img/themes/random.png">
                                            </div>
                                            <span class="theme-button-title themes-random-title">случайно</span>
                                        </div>
                                    </li>

                                    <li class="theme"
                                        ng-repeat="theme in vm.themes track by $index"
                                        ng-click="vm.chooseTheme(theme)"
                                        ng-class="{active: theme === vm.activeTheme}"
                                        ng-style="{'background-image': 'url({{ theme.previewImage }})', 'background-color': '#d8d6d6'}">
                                        <div class="theme-overlay activatable">
                                            <!--<div class="spinner" ng-if="theme === vm.activeTheme && vm.loading()"></div>-->
                                        </div>
                                    </li>

                                    <li class="theme theme-button themes-list-button" ng-click="vm.openAuthors()">
                                        <div class="themes-authors">
                                            <span class="theme-button-title">информация<br>об авторах</span>
                                        </div>
                                    </li>
                                </ul>
                        </div>

                        <button ng-if="vm.hasPrev()" class="themes-arrow arrow left-arrow" ng-click="vm.prev()"></button>
                        <button ng-if="vm.hasNext()" class="themes-arrow arrow right-arrow" ng-click="vm.next()"></button>
                    </div>
                </div>
            </div>
        `,
        scope: {
            themes: '='
        },
        controller: ThemesPanel,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"79":[function(require,module,exports){
"use strict";

/*@ngInject*/
ContentTile.$inject = ["imageLoader", "colorUtils"];
function ContentTile(imageLoader, colorUtils) {
    const createGradient = overlay => {
        const colorObj = (typeof overlay === 'string') ? colorUtils.getRgbFromString(overlay || '0, 0, 0') : overlay;

        return {
            start: colorUtils.createRgbaString(colorObj.r, colorObj.g, colorObj.b, 1),
            stop: colorUtils.createRgbaString(colorObj.r, colorObj.g, colorObj.b, 0)
        };
    };

    const setImage = () => {
        const gradient = createGradient(this.tileInfo.overlay);

        this.backgroundStyle = {
            backgroundImage: `linear-gradient(to top, ${gradient.start}, ${gradient.stop} 40%), url(${this.tileInfo.image})`
        };
    };

    const loadImage = () => {
        imageLoader
            .load(this.tileInfo.image)
            .then(() => {
                this.tile.setExtendedInfo(Object.assign({}, this.tileInfo, { imageOk: true }));
                setImage();
            })
            .catch(() => {
                this.tile.regressToOrdinaryTile();
            });
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event
        };

        this.choose({ tile: this.tile, data });
    };

    this.$onInit = () => {
        this.tileInfo = this.tile.extendedInfo;
        this.theme = this.tileInfo.theme;
        this.title = this.tile.customTitle || this.tileInfo.title || (this.tile.title !== '' ? this.tile.title : this.tile.hostname);

        if (this.tileInfo.imageOk) {
            setImage();
        } else {
            loadImage();
        }
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component content-tile">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background" ng-style="vm.backgroundStyle"></div>
                    <a class="tile-link" ng-href="{{::vm.tile.url}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content" ng-class="{ light: vm.theme === 'light', dark: vm.theme !== 'light' }">

                            <div class="tile-layout content-tile-layout">
                                <div class="tile-title-container">
                                    <span class="tile-title" ng-bind-html="::vm.title | insertNbsp:true"></span>
                                </div>
                            </div>

                            <tile-controls ng-class="{ light: vm.theme === 'light', dark: vm.theme !== 'light' }"
                                ng-if="!vm.noControls" close="vm.remove(site)"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        remove: '&',
        choose: '&'
    },
    controller: ContentTile,
    controllerAs: 'vm'
};
},{}],
"80":[function(require,module,exports){
"use strict";

/*@ngInject*/
CurrencyTile.$inject = ["$scope", "$interval", "currencyService", "widgetSettingsService"];
function CurrencyTile($scope, $interval, currencyService, widgetSettingsService) {
    const CURRENCY_UPDATE_INTERVAL = 60 * 1000;
    let currencyIntervalId;

    const updateCurrencies = () => {
        currencyService.request().then(currencies => {
            if (currencies !== undefined) {
                this.currencies = currencies;
                this.title = 'Курсы валют, ' + currencies.base;
                this.noData = false;
            } else {
                this.noData = true;
            }
            this.loading = false;
        });
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: 'rgba(0, 0, 0, .6)'
        };

        this.choose({tile: this.tile, data});
    };

    this.$onInit = () => {
        this.loading = true;
        this.noData = true;
        this.title = this.tile.title;
        this.currencies = { base: '', items: [ ] };

        updateCurrencies();
        currencyIntervalId = $interval(updateCurrencies, CURRENCY_UPDATE_INTERVAL);

        // currencies changed in "Настройки пульта" -> "Виджеты"
        $scope.$on('widget-settings:changed', () => updateCurrencies());
    };

    this.openSettings = () => {
        widgetSettingsService.openDialog('widgets');
    };

    this.$onDestroy = () => {
        $interval.cancel(currencyIntervalId);
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component currency-tile" ng-class="{'no-data': vm.noData}">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background"></div>
                    <a class="tile-link" ng-href="{{::vm.tile.url}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content light">

                            <div class="spinner" ng-if="vm.loading"></div>

                            <div class="tile-layout currency-layout" ng-if="!vm.loading">
                                <div class="currencies-area" ng-if="!vm.noData">
                                    <div class="currency" ng-repeat-start="c in vm.currencies.items" ng-class="$first ? 'usd' : 'euro'" title="{{ c.title }}">
                                        <span class="currency-name">{{ c.code }}</span>
                                        <div class="currency-rate">
                                            <span class="currency-rate-number" ng-bind="c.rate | formatCurrency"></span>
                                            <div class="currency-arrow-container" ng-class="{'bad-trend': c.badTrend}" ng-show="c.trend">
                                                <img class="currency-arrow">
                                            </div>
                                        </div>
                                    </div>
                                    <div class="currency-divider" ng-repeat-end ng-if="$first"></div>
                                </div>

                                <div class="no-data-area" ng-if="vm.noData">
                                    <img class="no-data-icon" src="/img/no-int-big-white.png">
                                </div>

                                <div class="tile-title-container">
                                    <span class="tile-title">{{ vm.title }}</span>
                                </div>
                            </div>
                            <tile-controls class="light" ng-if="!vm.noControls" close="vm.remove(data)" with-settings="true" open-settings="vm.openSettings()"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: CurrencyTile,
    controllerAs: 'vm'
};
},{}],
"81":[function(require,module,exports){
"use strict";

/*@ngInject*/
EmailTile.$inject = ["$attrs", "emailboxFactory", "imageLoader", "linkHandler", "objectUtils"];
function EmailTile($attrs, emailboxFactory, imageLoader, linkHandler, objectUtils) {
    const unloadAvatar = () => {
        imageLoader.unload(this.emailData.avatar);
    };

    const processEmailData = data => {
        unloadAvatar();
        this.emailData = data.emailData;
        this.noData = false;
    };

    const setNoData = data => {
        unloadAvatar();
        this.emailData = {
            avatar: '/img/extensions/at-sign.png',
            email: this.tile.title
        };
        this.noData = true;
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: 'rgb(22, 141, 226)'
        };

        this.choose({tile: this.tile, data});
    };

    this.openMailSettings = () => this.emailBox.openSettings && this.emailBox.openSettings();

    this.handleComposeClick = $event => {
        $event.stopPropagation();
        $event.preventDefault();
        const data = {
            event: $event,
            color: '#ff9c00'
        };

        linkHandler.handleAction('expand-and-open', 'https://e.mail.ru/compose/', data);
    };

    this.$onInit = () => {
        this.emailBox = { };
        this.emailData = { };
        this.noData = true;

        void 0;

        emailboxFactory.create().then(emailBox => {
            this.emailBox = emailBox;
            this.emailBox.setDataListener(processEmailData, setNoData);
        });
    };

    this.$onDestroy = () => {
        if (!objectUtils.isEmpty(this.emailBox)) {
            this.emailBox.removeDataListener();
            this.emailBox = null;
        }
    };
}

module.exports = {
        restrict: 'E',
        template: `
            <div class="tile-component email-tile">
                <div class="tile-content-outer-wrapper">
                    <div class="tile-content-inner-wrapper">
                        <div class="tile-background"></div>
                        <a class="tile-link" ng-href="{{::vm.tile.url}}" ng-click="vm.handleClick($event)">
                            <div class="tile-content light">
                                <div class="tile-layout email-layout">
                                    <div class="emaildata-area">
                                        <img class="email-avatar" ng-src="{{vm.emailData.avatar}}" ng-class="{'no-data': vm.noData}">
                                    </div>
                                    <div class="tile-title-container">
                                        <span class="tile-title">{{vm.emailData.email}}</span>
                                    </div>
                                </div>

                                <tile-controls class="light" ng-if="!vm.noControls" close="vm.remove(data)" with-settings="true" open-settings="vm.openMailSettings()"></tile-controls>
                            </div>
                        </a>
                    </div>
                </div>
                <button class="email-button {{vm.emailData.mailCountClass}}"
                    ng-class="{'no-mail-count': vm.emailData.mailCount < 1}"
                    ng-if="!vm.noData && !vm.noControls"
                    ng-click="vm.handleComposeClick($event)"
                >
                    <span class="mail-count" title="Непрочитанных писем: {{vm.emailData.mailCount}}" ng-bind="vm.emailData.mailCount | notificationCount"></span>
                    <div class="compose-image-container">
                        <img class="compose-image" src="/img/pencil.png">
                    </div>
                </button>
            </div>
        `,
        bindings: {
            tile: '<',
            noControls: '<',
            choose: '&',
            remove: '&'
        },
        controller: EmailTile,
        controllerAs: 'vm'
    };
},{}],
"82":[function(require,module,exports){
"use strict";

/*@ngInject*/
HoroTile.$inject = ["horoService", "ngDialog"];
function HoroTile(horoService, ngDialog) {
    const processDataCallback = data => {
        this.horo = data;
        this.horo.zodiac = horoService.getZodiacById(data.id);
        this.tile.setUrl(data.url);
        this.title = this.horo.zodiac.name;
        this.noData = false;
        this.loading = false;
    };

    const noDataCallback = () => {
        this.noData = true;
        this.loading = false;
        this.title = this.tile.title;
    };

    this.openSettings = () => {
        this.settingsDialog = ngDialog.open({
            template: '<horo-settings></horo-settings>',
            plain: true,
            className: 'horo-settings',
            appendTo: 'body'
        });

        this.settingsDialog.closePromise.then(data => {
            this.settingsDialog = null;
        });
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: '#3F1782'
        };

        this.choose({ tile: this.tile, data });
    };

    this.$onInit = () => {
        this.loading = true;
        this.noData = true;
        this.horo = {
            url: this.tile.url
        };
        this.title = this.tile.title;
        this.predictionReplacer = 'Ваш прогноз на\u00a0сегодня';

        horoService.setDataListener(processDataCallback, noDataCallback);
    };

    this.$onDestroy = () => {
        horoService.removeDataListener();
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component horo-tile" ng-class="{'no-data': vm.noData, 'with-image': !vm.loading && !vm.noData}">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background" ng-class="{'with-image': !vm.loading && !vm.noData}"></div>
                    <a class="tile-link" ng-href="{{vm.horo.url}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content light">

                            <div class="spinner" ng-if="vm.loading"></div>

                            <div class="tile-layout" ng-if="!vm.loading">
                                <div class="horo-image-area" ng-if="!vm.noData">
                                    <img ng-src="{{vm.horo.zodiac.image}}" class="square image">
                                </div>

                                <div class="prediction-area" ng-if="!vm.noData">
                                    <span class="prediction prediction-full" ng-bind-html="vm.horo.prediction | capitalize | insertNbsp"></span>
                                    <span class="prediction prediction-medium" ng-bind-html="vm.predictionReplacer | addDate | capitalize | insertNbsp"></span>
                                    <span class="prediction prediction-short" ng-bind-html="vm.predictionReplacer | capitalize | insertNbsp"></span>
                                </div>

                                <div class="no-data-area" ng-if="vm.noData">
                                    <img class="no-data-icon" src="/img/no-int-big-white.png">
                                </div>

                                <div class="tile-title-container horo-title-container">
                                    <span class="tile-title horo-title">{{vm.title}}</span>
                                </div>
                            </div>

                            <tile-controls class="light" ng-if="!vm.noControls"
                                           close="vm.remove(site)"
                                           with-settings="!vm.noData"
                                           open-settings="vm.openSettings()"></tile-controls>

                        </div>

                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: HoroTile,
    controllerAs: 'vm'
};
},{}],
"83":[function(require,module,exports){
"use strict";

/*@ngInject*/
MediaTile.$inject = ["mediaService", "arrayUtils", "imageLoader"];
function MediaTile(mediaService, arrayUtils, imageLoader) {
    const checkMediaItemsImagesAndRemoveIfNoImage = () => {
        const promises = this.data.mediaItems.map(item => {
            return imageLoader.load(item.image)
                .then(url => {
                    return true;
                }).catch(() => {
                    return false;
                });
        });

        return Promise.all(promises).then(data => {
            this.data.mediaItems = this.data.mediaItems.filter((item, index) => {
                return data[index];
            });

            if (this.data.mediaItems.length === 0) {
                this.tile.regressToOrdinaryTile();
            }
        });
    };

    const updateMedia = () => {
        mediaService.request(this.tile.mediaType, this.tile.apiUrl)
            .then(data => {
                if (data && data.mediaItems.length > 0) {
                    this.data = data;
                    this.setActiveItem(0);
                    this.dots = new Array(data.mediaItems.length);
                    checkMediaItemsImagesAndRemoveIfNoImage();
                } else {
                    this.tile.regressToOrdinaryTile();
                }
            })
            .catch(() => {
                this.tile.regressToOrdinaryTile();
            })
            .finally(() => {
                this.loading = false;
            });
    };

    this.setActiveItem = index => {
        this.activeIndex = index;

        this.activeItem = this.data.mediaItems[this.activeIndex];
        this.tile.setUrl(this.activeItem.url);
    };

    this.next = event => {
        event.stopPropagation();
        event.preventDefault();

        this.setActiveItem(arrayUtils.getNextIndex(this.data.mediaItems.length, this.activeIndex));
    };

    this.prev = event => {
        event.stopPropagation();
        event.preventDefault();

        this.setActiveItem(arrayUtils.getPrevIndex(this.data.mediaItems.length, this.activeIndex));
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: this.tile.mainColor
        };

        this.choose({ tile: this.tile, data });
    };

    this.$onInit = () => {
        this.loading = true;
        this.data = { };
        this.activeIndex = 0;
        this.activeItem = { };

        updateMedia();
    };

    this.$onDestroy = () => {

    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component media-tile {{vm.tile.className}}" ng-class="{ loading: vm.loading}">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background media-tile-background"></div>
                    <div class="tile-background media-tile-background media-small-tile-background"
                        ng-style="{ backgroundImage: (vm.activeItem.image | bgImage) }">
                    </div>
                    <a class="tile-link media-tile-link" ng-href="{{vm.tile.url || vm.tile.defaultUrl}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content media-content light">
                            <div class="spinner" ng-if="vm.loading"></div>

                            <div class="tile-layout media-layout" ng-if="!vm.loading">
                                <div class="media-header">
                                    <div class="media-title-image media-title-image-left"></div>
                                    <span class="media-title" ng-bind="::vm.tile.title"></span>
                                    <div class="media-title-image media-title-image-right"></div>
                                </div>
                                <div class="media-items-container">
                                    <ul class="media-items">
                                        <li class="media-item"
                                            ng-repeat="item in vm.data.mediaItems"
                                            ng-class="{ active: $index === vm.activeIndex }"
                                            ng-style="{ backgroundImage: (item.image | bgImage) }">
                                            <span class="media-item-text" ng-bind-html="item.title | capitalize | insertNbsp"></span>
                                        </li>
                                    </ul>

                                    <img class="media-arrow media-arrow-left" src="img/media-tile/media-arrow-left.svg" ng-click="vm.prev($event)">
                                    <img class="media-arrow media-arrow-right" src="img/media-tile/media-arrow-right.svg" ng-click="vm.next($event)">
                                </div>
                                <div class="media-active-item-container">
                                    <div class="media-active-item">
                                        <span class="media-item-text" ng-bind-html="vm.activeItem.title | capitalize | insertNbsp"></span>
                                    </div>
                                    <div class="tile-title-container media-description-container">
                                        <span class="tile-title media-description" ng-bind="::vm.tile.title"></span>
                                    </div>
                                </div>
                            </div>

                            <tile-controls class="dark" ng-if="!vm.noControls" close="vm.remove()"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: MediaTile,
    controllerAs: 'vm'
};
},{}],
"84":[function(require,module,exports){
"use strict";

/*@ngInject*/
function MusicTile() {
    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event
        };

        this.choose({tile: this.tile, data});
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component music-tile">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background"></div>
                    <a class="tile-link" href="#" ng-click="vm.handleClick($event)">
                        <div class="tile-content light">
                            <div class="tile-layout music-layout">
                                <div class="tile-title-container">
                                    <span class="tile-title">{{::vm.tile.title}}</span>
                                </div>
                            </div>

                            <tile-controls class="light" ng-if="!vm.noControls" close="vm.remove(data)"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: MusicTile,
    controllerAs: 'vm'
};
},{}],
"85":[function(require,module,exports){
"use strict";

/*@ngInject*/
ShowcaseTile.$inject = ["$scope", "showcaseFactory", "objectUtils"];
function ShowcaseTile($scope, showcaseFactory, objectUtils) {
    this.getStyleForImage = index => {
        const preview = this.preview;
        return {
            backgroundImage: `url(${preview.images[index]}), url(${preview.fallbackImages[index]})`
        };
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: 'rgba(0, 0, 0, .6)',
            template: this.showcaseService.template,
            className: this.showcaseService.className
        };

        this.choose({ tile: this.tile, data });
    };

    this.$onInit = () => {
        this.showcaseService = showcaseFactory.create(this.tile.showcaseType);
        this.noData = false;

        this.showcaseService.getImagesForPreview()
            .then(preview => {
                if (objectUtils.isObject(preview)) {
                    this.preview = preview;
                    this.noData = false;
                } else {
                    this.noData = true;
                }
            })
            .catch(() => {
                this.noData = true;
            });
    };

    this.$onDestroy = () => {
        this.showcaseService = null;
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component showcase-tile">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background"></div>
                    <a class="tile-link" ng-href="#" ng-click="vm.handleClick($event)">
                        <div class="tile-content light">
                            <div class="tile-layout">
                                <div class="showcase-images-area" ng-if="!vm.noData">
                                    <div class="showcase-preview"
                                        ng-repeat="image in vm.preview.images track by $index"
                                        ng-style="vm.getStyleForImage($index)">
                                    </div>
                                </div>

                                <div class="no-data-area" ng-if="vm.noData">
                                    <img class="no-data-icon" src="/img/no-int-big-white.png">
                                </div>

                                <div class="tile-title-container">
                                    <span class="tile-title" ng-bind="vm.tile.title"></span>
                                </div>
                            </div>

                            <tile-controls class="light" ng-if="!vm.noControls" close="vm.remove(site)">
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: ShowcaseTile,
    controllerAs: 'vm'
};
},{}],
"86":[function(require,module,exports){
"use strict";

/*@ngInject*/
SiteTile.$inject = ["siteImageService", "objectUtils"];
function SiteTile(siteImageService, objectUtils) {

    const populateMeta = site => {
        const meta = site.meta;
        const DEFAULT_BACKGROUND = 'rgba(0, 0, 0, 0.6)';

        if (site.isDomain) {
            if (meta.customTile === true && meta.title) {
                this.title = meta.title;
            } else {
                this.title = site.hostname;
            }
        } else {
            this.title = meta.title || site.hostname;
        }

        if (site.customTitle) {
            this.title = site.customTitle;
        }

        this.displayAsDomain = site.isDomain || (meta.customTile === true && meta.imageForUrl === true);

        if (meta.image) {
            this.image = meta.image;
        }

        if (meta.favicon === true && meta.image !== undefined) {
            this.color = DEFAULT_BACKGROUND;
            this.theme = 'light';
        } else {
            this.color = meta.color || DEFAULT_BACKGROUND;
            this.theme = meta.theme || 'light';
        }

        this.square = meta.square === true;
        this.border = meta.border === true;
        this.favicon = meta.favicon === true;

        if (objectUtils.isObject(meta.extendedInfo)) {
            site.setExtendedInfo(meta.extendedInfo);
        }
    };

    const loadTileMeta = (site, silentMode) => {
        this.loading = !silentMode;

        siteImageService.getMeta(site.url).then(meta => {
            void 0;
            site.setMeta(meta);

            populateMeta(site);
        }).finally(() => {
            this.loading = false;
        });
    };

    const update = site => {
        if (!site) {
            this.loading = false;
        }

        void 0;

        if (site.hasMeta) {
            void 0;

            if (site.meta.hasOwnProperty('temporary') && site.meta.temporary === true) {
                loadTileMeta(site, true);
            }

            populateMeta(site);
        } else {
            loadTileMeta(site, false);
        }
    };

    this.hasImage = () => {
        return this.image !== undefined;
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: this.color
        };

        this.choose({tile: this.tile, data});
    };

    this.$onChanges = changes => {
        // cause we handle initialization of value in $onInit handler
        if (!changes.tile.isFirstChange()) {
            update(changes.tile.currentValue);
        }
    };

    this.$onInit = () => {
        this.loading = false;
        update(this.tile);
    };

    this.$onDestroy = () => {

    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component site-tile">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background" ng-style="{ 'background-color': vm.color }"></div>
                    <a class="tile-link" ng-href="{{::vm.tile.url}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content" ng-class="{ light: vm.theme === 'light', dark: vm.theme !== 'light' }">

                            <div class="spinner" ng-if="vm.loading"></div>

                            <div class="tile-layout site-domain-layout" ng-if="!vm.loading && vm.displayAsDomain">
                                <div class="domain-image-area">
                                    <img ng-class="{ square: vm.square, image: vm.favicon !== true, favicon: vm.favicon === true }"
                                        ng-src="{{::vm.image}}" ng-if="vm.hasImage()">
                                    <span class="domain-text" ng-if="!vm.hasImage()" ng-bind="::vm.tile.hostname | removeTopDomain | insertWraps | insertNbHyphen"></span>
                                </div>
                                <div class="tile-title-container">
                                    <span class="tile-title" ng-bind-html="vm.title | insertNbsp:true"></span>
                                </div>
                            </div>

                            <div class="tile-layout site-page-layout" ng-if="!vm.loading && !vm.displayAsDomain">
                                <div class="page-image-area">
                                    <img ng-class="{ square: vm.square, image: vm.favicon !== true, favicon: vm.favicon === true }"
                                        ng-src="{{::vm.image}}" ng-if="vm.hasImage()">
                                    <div class="page-text-container" ng-if="!vm.hasImage()">
                                        <span class="page-text" ng-bind="::vm.tile.hostname | removeTopDomain | insertWraps | insertNbHyphen"></span>
                                    </div>
                                </div>
                                <div class="page-title-container">
                                    <span class="page-title" ng-bind-html="vm.title | insertNbsp"></span>
                                </div>
                            </div>
                            <tile-controls ng-class="{ light: vm.theme === 'light', dark: vm.theme !== 'light' }" ng-if="!vm.noControls" close="vm.remove(site)"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        remove: '&',
        choose: '&'
    },
    controller: SiteTile,
    controllerAs: 'vm'
};
},{}],
"87":[function(require,module,exports){
"use strict";

/*@ngInject*/
SocialTile.$inject = ["$interval", "socialService"];
function SocialTile($interval, socialService) {
    const SOCIAL_DATA_INTERVAL = 30 * 1000;
    let socialDataIntervalId;

    const getColorForNetwork = network => {
        const colors = {
            vk: '#34689B',
            mm: '#168DE2',
            ok: '#F57527',
            tw: '#00ACED'
        };

        return colors[network];
    };

    const getSocialMeta = () => {
        const fullInfo = Object.assign({}, { url: this.tile.url }, this.tile.extendedInfo);
        return socialService.getDataForTile(fullInfo)
            .then(meta => {
                void 0;
                if (meta) {
                    if (!meta.error) {
                        this.title = meta.name;
                        this.avatar = meta.image;
                        this.online = meta.online;
                        this.network = meta.network;
                    } else if (meta.error === 'not_social') {
                        this.tile.revertToOrdinaryTile();
                    }
                } else {
                    this.tile.regressToOrdinaryTile();
                }
            }).catch(() => {
                this.tile.regressToOrdinaryTile();
            }).finally(() => {
                this.loading = false;
            });
    };

    this.handleClick = $event => {
        $event.preventDefault();

        if (this.choose !== undefined) {
            const data = {
                event: $event,
                color: getColorForNetwork(this.network)
            };

            this.choose({ tile: this.tile, data });
        }
    };

    this.$onInit = () => {
        this.loading = true;
        getSocialMeta();
        socialDataIntervalId = $interval(getSocialMeta, SOCIAL_DATA_INTERVAL);
    };

    this.$onDestroy = () => {
        $interval.cancel(socialDataIntervalId);
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component social-tile {{::vm.network}}">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background"></div>
                    <a class="tile-link" ng-href="{{::vm.tile.url}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content light">

                            <div class="spinner" ng-if="vm.loading"></div>

                            <div class="tile-layout social-layout" ng-if="!vm.loading">
                                <div class="social-avatar-area">
                                    <div class="social-avatar-container">
                                        <img class="social-avatar" ng-src="{{vm.avatar}}" ng-class="{'no-data': vm.noData}">
                                        <div ng-if="vm.online" class="is-online"></div>
                                        <div class="network-logo"></div>
                                    </div>
                                </div>
                                <div class="tile-title-container">
                                    <span class="tile-title">{{vm.title}}</span>
                                </div>
                            </div>

                            <tile-controls class="light" ng-if="!vm.noControls" close="vm.remove(data)"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: SocialTile,
    controllerAs: 'vm'
};
},{}],
"88":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    BirthdayPicker.$inject = ["$scope"];
    function BirthdayPicker($scope) {
        const determineZodiacId = (day, month) => {
            if ((month == 3 && day >= 21) || (month == 4 && day <= 20)) {
                return 1;
            } else if ((month == 4 && day >= 21) || (month == 5 && day <= 20)) {
                return 2;
            } else if ((month == 5 && day >= 21) || (month == 6 && day <= 20)) {
                return 3;
            } else if ((month == 6 && day >= 22) || (month == 7 && day <= 22)) {
                return 4;
            } else if ((month == 7 && day >= 23) || (month == 8 && day <= 23)) {
                return 5;
            } else if ((month == 8 && day >= 24) || (month == 9 && day <= 23)) {
                return 6;
            } else if ((month == 9 && day >= 24) || (month == 10 && day <= 23)) {
                return 7;
            } else if ((month == 10 && day >= 24) || (month == 11 && day <= 22)) {
                return 8;
            } else if ((month == 11 && day >= 23) || (month == 12 && day <= 21)) {
                return 9;
            } else if ((month == 1 && day <= 20) || (month == 12 && day >= 22)) {
                return 10;
            } else if ((month == 1 && day >= 21) || (month == 2 && day <= 18)) {
                return 11;
            } else if ((month == 2 && day >= 19) || (month == 3 && day <= 20)) {
                return 12;
            }
        };

        const createDaysArray = size => {
            return Array.apply(null, new Array(size || 31)).map((item, index) => {
                return { id: index + 1 };
            });
        };

        this.monthDays = createDaysArray(this.bday.month.days);

        this.months = [
            {
                id: 1,
                name: 'января',
                days: 31
            },
            {
                id: 2,
                name: 'февраля',
                days: 29
            },
            {
                id: 3,
                name: 'марта',
                days: 31
            },
            {
                id: 4,
                name: 'апреля',
                days: 30
            },
            {
                id: 5,
                name: 'мая',
                days: 31
            },
            {
                id: 6,
                name: 'июня',
                days: 30
            },
            {
                id: 7,
                name: 'июля',
                days: 31
            },
            {
                id: 8,
                name: 'августа',
                days: 31
            },
            {
                id: 9,
                name: 'сентября',
                days: 30
            },
            {
                id: 10,
                name: 'октября',
                days: 31
            },
            {
                id: 11,
                name: 'ноября',
                days: 30
            },
            {
                id: 12,
                name: 'декабря',
                days: 31
            }
        ];

        const offGroup = $scope.$watchCollection(() => {
            return [this.bday.day, this.bday.month];
        }, (newValues, oldValues) => {
            const day = newValues[0];
            const month = newValues[1];

            if (month.id !== oldValues[1].id) {
                this.monthDays = createDaysArray(month.days);

                if (this.monthDays.length < this.bday.day.id) {
                    this.bday.day.id = this.monthDays.length;
                }
            }

            if (day.id && month.id) {
                this.onChange({id: determineZodiacId(day.id, month.id)});
            }
        });

        $scope.$on('destroy', () => {
            offGroup();
        });
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="birthday-picker">
                <dropdown class="birthday-days"
                          items="birthdayPicker.monthDays"
                          disp-prop="'id'"
                          name="'день'"
                          dd-model="birthdayPicker.bday.day">
                </dropdown>

                <dropdown class="birthday-months"
                          items="birthdayPicker.months"
                          disp-prop="'name'"
                          name="'месяц'"
                          dd-model="birthdayPicker.bday.month">
                </dropdown>
            </div>
        `,
        scope: {
            onChange: '&',
            bday: '='
        },
        controller: BirthdayPicker,
        controllerAs: 'birthdayPicker',
        bindToController: true
    };
};

},{}],
"89":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    function Dropdown() {
        this.dropped = false;

        this.drop = () =>{
            this.dropped = true;
        };

        this.pick = () => {
            this.dropped = false;
        };

        this.handleLabelClick = () => {
            if (this.dropped) {
                this.pick();
            } else {
                this.drop();
            }
        };

        this.select = item => {
            this.ddModel = item;
            this.pick();
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div tabindex="-1" ng-blur="dropdown.pick()" class="dropdown-wrapper" ng-class="{'dropped': dropdown.dropped}">
                <div class="dropdown-label" ng-click="dropdown.handleLabelClick()">
                  <span class="dropdown-label-text" ng-bind="dropdown.ddModel[dropdown.dispProp] || dropdown.name"></span>
                  <img class="dropdown-arrow" src="/img/drop-arrow.png">
                </div>
                <div class="dropdown" ng-if="dropdown.dropped">
                    <div class="dropdown-container">
                        <ul class="dropdown-list">
                            <li class="dropdown-item" ng-repeat="item in dropdown.items" ng-click="dropdown.select(item)">
                                <span class="dropdown-item-text" ng-bind="item[dropdown.dispProp]"></span>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>
        `,
        scope: {
            items: '=',
            name: '=',
            dispProp: '=',
            ddModel: '=',
            onSelect: '&'
        },
        controller: Dropdown,
        controllerAs: 'dropdown',
        bindToController: true
    };
};
},{}],
"90":[function(require,module,exports){
"use strict";

/*@ngInject*/
HoroSettings.$inject = ["$scope", "horoService"];
function HoroSettings($scope, horoService) {
    this.selectZodiac = id => {
        this.settings.id = id;

        this.selectedZodiac = this.zodiacs.find(zodiac => {
            return zodiac.id === this.settings.id;
        });
    };

    this.handleTileClick = zodiacId => {
        this.selectZodiac(zodiacId);
        this.settings.bday = { day: {}, month: {} };
    };

    this.save = () => {
        horoService.updateDataManually(this.settings).then(this.closeThisDialog);
    };

    this.$onInit = () => {
        this.horo = horoService.data;
        this.selectedZodiac = this.horo.zodiac;

        this.settings = {
            bday: angular.copy(this.horo.bday) || { day: {}, month: {} },
            id: this.horo.id,
            manually: true
        };

        this.zodiacs = horoService.zodiacs;
        this.dialogId = $scope.$parent.ngDialogId;
    };
}

module.exports = {
    template: `
        <dialog-wrapper dialog-id="vm.dialogId">
            <div class="dialog-content horo-dialog-content" ng-click="horoSettings.handleDialogClick($event)">
                <div class="horo-tile-block">
                  <div class="tile-component horo-tile horo-settings-tile">
                      <div class="tile-content light">
                          <div class="tile-layout">
                              <div class="horo-image-area">
                                  <img ng-src="{{horoSettings.selectedZodiac.image}}" class="square image">
                              </div>
                              <div class="prediction-area">
                                   <span class="prediction prediction-short">Ваш прогноз на сегодня</span>
                              </div>
                          </div>
                      </div>
                  </div>

                </div>
                <div class="horo-settings-block">
                    <span class="dialog-title horo-settings-title">Настройки</span>
                    <div class="horo-settings-spacer-30"></div>

                    <div class="horo-settings-content">
                        <div class="birthday">
                            <span class="birthday-text">выберите знак зодиака или день своего рождения</span>
                            <birthday-picker on-change="horoSettings.selectZodiac(id)" bday="horoSettings.settings.bday"></birthday-picker>
                        </div>

                        <div class="horo-settings-spacer-30"></div>

                        <div class="zodiac-container">
                            <div class="tile-component zodiac-tile animated-tile"
                                 ng-click="horoSettings.handleTileClick(zodiac.id)"
                                 ng-repeat="zodiac in horoSettings.zodiacs"
                                 ng-class="{'selected': zodiac.id === horoSettings.settings.id}">
                                <div class="tile-content zodiac-tile-content">
                                    <div class="tile-layout">
                                        <div class="zodiac-image-area">
                                            <img class="zodiac-image" ng-src="{{zodiac.imageDark}}">
                                        </div>
                                        <div class="tile-title-container">
                                            <span class="tile-title zodiac-name">{{zodiac.name}}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="horo-settings-spacer-30"></div>

                        <button class="action-button primary-button" ng-click="horoSettings.save()">Сохранить настройки</button>
                    </div>
                </div>
            </div>
        </dialog-wrapper>
    `,
    controller: HoroSettings,
    controllerAs: 'horoSettings'
};
},{}],
"91":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    function MediaItems() {

        this.activeIndex = 0;

        const shift = () => {
            this.position.left = `${-100 * this.activeIndex}%`;
        };

        this.position = {
            left: 0
        };

        this.dots = new Array(this.items.length);

        this.handleDotsClick = event => {
            event.stopPropagation();
            event.preventDefault();
        };

        this.choose = index => {
            this.activeIndex = index;
            this.onChange({ index: this.activeIndex });
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div class="media-items-container">
                <ul class="media-items">
                    <li class="media-item"
                        ng-repeat="item in vm.items"
                        ng-class="{ active: $index === vm.activeIndex }"
                        ng-style="{ backgroundImage: item.image }">
                        <span class="media-item-text" ng-bind="::item.title"></span>
                    </li>
                </ul>
                <ul class="media-dots" ng-click="vm.handleDotsClick($event)">
                    <li class="media-dot"
                        ng-class="{ active: $index === vm.activeIndex }"
                        ng-repeat="dot in vm.dots track by $index"
                        ng-click="vm.choose($index)">
                    </li>
                </ul>
            </div>
        `,
        scope: {
            items: '=',
            onChange: '&'
        },
        controller: MediaItems,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{}],
"92":[function(require,module,exports){
"use strict";

const TileType = require('../../../common/models/tile-type');

module.exports = /*@ngInject*/ function() {

    /*@ngInject*/
    TileComponent.$inject = ["$attrs"];
    function TileComponent($attrs) {
        this.choose = data => {
            if (angular.isDefined($attrs.choose)) {
                this.chooseTile({ tile: this.tile, data });
            }
        };

        this.remove = () => {
            if (angular.isDefined($attrs.remove)) {
                this.removeTile({ tile: this.tile });
            }
        };
    }

    return {
        restrict: 'E',
        replace: true,
        template: `
            <div ng-switch="vm.tile.displayType">
                <!-- EMail tile -->
                <email-tile ng-switch-when="${TileType.EMAIL}" tile="vm.tile" data-highlight="{{vm.tile.id}}" choose="vm.choose(data)" remove="vm.remove()" no-controls="vm.noControls"></email-tile>
                <!-- Music tile -->
                <music-tile ng-switch-when="${TileType.MUSIC}" tile="vm.tile" data-highlight="{{vm.tile.id}}" choose="vm.choose()" remove="vm.remove()" no-controls="vm.noControls"></music-tile>
                <!-- Currency tile -->
                <currency-tile ng-switch-when="${TileType.CURRENCY}" tile="vm.tile" data-highlight="{{vm.tile.id}}" choose="vm.choose(data)" remove="vm.remove()" no-controls="vm.noControls"></currency-tile>
                <!-- Weather tile -->
                <weather-tile ng-switch-when="${TileType.WEATHER}" tile="vm.tile" data-highlight="{{vm.tile.id}}" choose="vm.choose(data)" remove="vm.remove()" no-controls="vm.noControls"></weather-tile>
                <!-- Horo tile -->
                <horo-tile ng-switch-when="${TileType.HORO}" tile="vm.tile" data-highlight="{{vm.tile.id}}" choose="vm.choose(data)" remove="vm.remove()" no-controls="vm.noControls"></horo-tile>
                <!-- Content tile -->
                <content-tile ng-switch-when="content" tile="vm.tile" data-highlight="{{vm.tile.id}}" remove="vm.remove()" choose="vm.choose(data)" no-controls="vm.noControls"></content-tile>
                <!-- Showcase tile -->
                <showcase-tile ng-switch-when="${TileType.SHOWCASE}" tile="vm.tile" data-highlight="{{vm.tile.id}}" choose="vm.choose(data)" remove="vm.remove()" no-controls="vm.noControls"></showcase-tile>
                <!-- Social tile -->
                <social-tile ng-switch-when="social" tile="vm.tile" data-highlight="{{vm.tile.id}}" remove="vm.remove()" choose="vm.choose(data)" no-controls="vm.noControls"></social-tile>
                <!-- Media tile -->
                <media-tile ng-switch-when="${TileType.MEDIA}" tile="vm.tile" data-highlight="{{vm.tile.id}}" remove="vm.remove()" choose="vm.choose(data)" no-controls="vm.noControls"></media-tile>
                <!-- Site tile -->
                <site-tile ng-switch-when="${TileType.SITE}" tile="vm.tile" data-highlight="{{vm.tile.id}}" remove="vm.remove()" choose="vm.choose(data)" no-controls="vm.noControls"></site-tile>
                <!-- Special -->
                <special-tile ng-switch-when="special" tile="vm.tile" data-highlight="{{vm.tile.id}}" remove="vm.remove()" no-controls="vm.noControls"></special-tile>
                <!-- Blank -->
                <div ng-switch-default class="blank-tile"></div>
            </div>
        `,
        scope: {
            tile: '=',
            noControls: '=',
            chooseTile: '&choose',
            removeTile: '&remove'
        },
        controller: TileComponent,
        controllerAs: 'vm',
        bindToController: true
    };
};
},{"../../../common/models/tile-type":248}],
"93":[function(require,module,exports){
"use strict";

/*@ngInject*/
function TileControls() {
    this.closeClick = $event => {
        $event.stopPropagation();
        $event.preventDefault();
        this.close();
    };

    this.pinClick = $event => {
        $event.stopPropagation();
        $event.preventDefault();
        this.pin();
    };

    this.unpinClick = $event => {
        $event.stopPropagation();
        $event.preventDefault();
        this.unpin();
    };

    this.settingsClick = $event => {
        $event.stopPropagation();
        $event.preventDefault();
        this.openSettings();
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <ul class="tile-controls fader">
            <li class="tile-control">
                <button class="tile-control-button remove" type="button" ng-click="vm.closeClick($event)"></button>
            </li>
            <li class="tile-control" ng-if="vm.withPin">
                <button class="tile-control-button pin" type="button" ng-click="vm.pinClick($event)" ng-if="!vm.pinned"></button>
                <button class="tile-control-button unpin" type="button" ng-click="vm.unpinClick($event)" ng-if="vm.pinned"></button>
            </li>
            <li class="tile-control" ng-if="vm.withSettings">
                <button class="tile-control-button options" type="button" ng-click="vm.settingsClick($event)"></button>
            </li>
        </ul>
    `,
    bindings: {
        close: '&',
        pin: '&',
        unpin: '&',
        withPin: '<',
        pinned: '<',
        openSettings: '&',
        withSettings: '<'
    },
    controller: TileControls,
    controllerAs: 'vm'
};
},{}],
"94":[function(require,module,exports){
"use strict";

/*@ngInject*/
WeatherTile.$inject = ["$scope", "$interval", "weatherService", "widgetSettingsService"];
function WeatherTile($scope, $interval, weatherService, widgetSettingsService) {
    const WEATHER_UPDATE_INTERVAL = 5 * 60 * 1000;
    let weatherInterval;

    const updateWeather = force => {
        weatherService.request(force === true).then(weather => {
            if (weather !== undefined) {
                this.weather = weather;
                this.title = this.weather.city;
                this.noData = false;
            }

            this.loading = false;
        });
    };

    this.isAboveZero = () => {
        return this.weather.temperature > 0;
    };

    this.handleClick = $event => {
        $event.preventDefault();

        const data = {
            event: $event,
            color: this.weather.temperatureColor
        };

        this.choose({ tile: this.tile, data });
    };

    this.$onInit = () => {
        this.loading = true;
        this.noData = true;
        this.weather = { };
        this.title = this.tile.title;

        updateWeather();
        weatherInterval = $interval(updateWeather, WEATHER_UPDATE_INTERVAL);

        // city / auto-detection changed in "Настройки пульта" -> "Виджеты"
        $scope.$on('widget-settings:changed', () => updateWeather(true));
    };

    this.openSettings = () => {
        widgetSettingsService.openDialog('widgets');
    };

    this.$onDestroy = () => {
        $interval.cancel(weatherInterval);
    };
}

module.exports = {
    restrict: 'E',
    template: `
        <div class="tile-component weather-tile" ng-class="{'no-data': vm.noData}">
            <div class="tile-content-outer-wrapper">
                <div class="tile-content-inner-wrapper">
                    <div class="tile-background" ng-style="{backgroundColor: vm.weather.temperatureColor }"></div>
                    <a class="tile-link" ng-href="{{::vm.tile.url}}" ng-click="vm.handleClick($event)">
                        <div class="tile-content light">
                            <div class="spinner" ng-if="vm.loading"></div>

                            <div class="tile-layout weather-layout" ng-if="!vm.loading">
                                <div class="weather-area" ng-if="!vm.noData">
                                    <div class="weather">
                                        <div class="weather-icon {{vm.weather.weatherIconClass}}"></div>
                                        <div class="weather-divider"></div>
                                        <div class="temperature">
                                            <span class="plus-sign" ng-if="vm.isAboveZero()">+</span>
                                            <span class="temperature-value" ng-bind="vm.weather.temperature | formatTemperature"></span>
                                        </div>
                                    </div>
                                </div>

                                <div class="no-data-area" ng-if="vm.noData">
                                    <img class="no-data-icon" src="/img/no-int-big-white.png">
                                </div>

                                <div class="tile-title-container">
                                    <span class="tile-title" ng-bind="vm.title | insertNbHyphen"></span>
                                </div>
                            </div>

                            <tile-controls class="light" ng-if="!vm.noControls" close="vm.remove()" with-settings="true" open-settings="vm.openSettings()"></tile-controls>
                        </div>
                    </a>
                </div>
            </div>
        </div>
    `,
    bindings: {
        tile: '<',
        noControls: '<',
        choose: '&',
        remove: '&'
    },
    controller: WeatherTile,
    controllerAs: 'vm'
};
},{}],
"95":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$document", "$q", function($document, $q) {
    return {
        restrict: 'A',
        link: (scope, element, attrs) => {
            const makeRgba = colors => {
                return ['rgba(', colors[0], ',', colors[1], ',', colors[2], ',', colors[3], ')'].join('');
            };

            const createContext = () => {
                return $document[0].createElement('canvas').getContext('2d');
            };

            const isTransparent = data => {
                return data[3] === 0;
            };

            const getDominantColor = data => {
                return [255, 255, 255, 1];
            };

            const loadImage = src => {
                return $q(resolve => {
                    const img = new Image();

                    if (src.substring(0, 5) !== 'data:') {
                        img.crossOrigin = 'Anonymous';
                    }

                    img.onload = () => {
                        const context = createContext();
                        context.drawImage(img, 0, 0);

                        return resolve(context.getImageData(0, 0, img.width, img.height).data);
                    };

                    img.src = src;
                });
            };

            const unwatch = attrs.$observe('bgColor', value => {
                if (value) {
                    loadImage(value).then(data => {
                        if (!isTransparent(data)) {
                            return element.css('background-color', makeRgba(data));
                        }

                        const dominantColor = getDominantColor(data);
                        element.css('background-color', makeRgba(dominantColor));
                    });
                }
            });

            scope.$on('$destroy', unwatch);
        }
    };
}];
},{}],
"96":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["imageLoader", function(imageLoader) {
    return {
        priority: 99,
        restrict: 'A',
        scope: {
            cspSrc: '@cspSrc'
        },
        link: (scope, element) => {
            let blobRef;

            const unwatch = scope.$watch('cspSrc', src => {
                if (!src) {
                    return;
                }

                imageLoader.get(src).then(blob => {
                    blobRef = blob;
                    element.attr('src', blob);
                });
            });

            scope.$on('$destroy', () => {
                unwatch();

                if (blobRef) {
                    imageLoader.unload(blobRef);
                }
            });
        }
    };
}];
},{}],
"97":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return {
        restrict: 'A',
        link: (scope, element) => {
            element[0].focus();
        }
    };
};
},{}],
"98":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$timeout", function($timeout) {
    return {
        restrict: 'A',
        link: (scope, element) => {
            const el = element[0];

            const pasteHandler = () => {
                $timeout(() => {
                    el.dispatchEvent(new CustomEvent('customPaste'));
                });
            };

            el.addEventListener('paste', pasteHandler);

            scope.$on('$destroy', () => {
                el.removeEventListener('paste', pasteHandler);
            });
        }
    };
}];
},{}],
"99":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return {
        scope: {
            fileread: "="
        },
        link(scope, element, attrs) {
            element.bind('change', changeEvent => {
                scope.$apply(() => {
                    scope.fileread = Array.from(changeEvent.target.files, file => new Blob([file], { type: file.type }));
                });
            });
        }
    };
};
},{}],
"100":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "focusService", function($rootScope, focusService) {
    return {
        restrict: 'A',
        link: (scope, element, attributes) => {
            const id = attributes.focusId;
            focusService.register(id, element[0]);

            const focusHandler  = event => {
                event.stopPropagation();
                $rootScope.$broadcast('focus:focus', id);
            };

            const blurHandler  = event => {
                event.stopPropagation();
                $rootScope.$broadcast('focus:blur', id);
            };

            element
                .on('focusin', focusHandler)
                .on('focusout', blurHandler);

            scope.$on('$destroy', () => {
                focusService.unregister(id);

                element
                    .off('focusin', focusHandler)
                    .off('focusout', blurHandler);
            });
        }
    };
}];
},{}],
"101":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return {
        restrict: 'A',
        scope: {
            placeholder: '=mutablePlaceholder'
        },
        link: (scope, element) => {
            const el = element[0];

            scope.$watch('placeholder', () => {
                el.placeholder = scope.placeholder;
            });
        }
    };
};
},{}],
"102":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["keyCodes", function(keyCodes) {
    return {
        restrict: 'A',
        link: (scope, element) => {
            const el = element[0];

            const keyDownHandler = event => {
                if (event.keyCode === keyCodes.ENTER) {
                    el.dispatchEvent(new CustomEvent('enter'));
                }
            };

            el.addEventListener('keydown', keyDownHandler);

            scope.$on('$destroy', () => {
                el.removeEventListener('keydown', keyDownHandler);
            });
        }
    };
}];
},{}],
"103":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return {
        restrict: 'A',
        link: (scope, element) => {
            const focus = () => {
                element[0].focus();
            };

            element.on('blur', focus);

            scope.$on('$destroy', () => {
                element.off('blur', focus);
            });
        }
    };
};
},{}],
"104":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rgbaster", function($rgbaster) {
    return {
        restrict: 'A',
        link: (scope, element, attrs) => {
            const unwatch = attrs.$observe('rgbaster', value => {
                if (value) {
                    $rgbaster.colors(value, {
                        success: payload => {
                            element.css('background-color', payload.dominant);/*payload.dominant === 'rgb(0,0,0)' ? 'rgb(255,255,255)' : payload.dominant)*/
                        }
                    });
                }
            });

            scope.$on('$destroy', unwatch);
        }
    };
}];
},{}],
"105":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$timeout", "$rootScope", "tileLayoutConfig", function($window, $timeout, $rootScope, tileLayoutConfig) {
    return {
        restrict: 'A',
        link: (scope, element, attrs) => {

            const el = element[0];
            const size = attrs.suggestsTileLayout || 'small';

            const getChildren = () => el.querySelectorAll('.tile-component');

            const applyStyles = () => {
                const children = getChildren();
                const numChildren = children.length;

                if (numChildren === 0) {
                    return;
                }

                const config = tileLayoutConfig.getConfig();

                angular.forEach(children, child => {
                    angular.element(child)
                        .css({
                            width: config[size].width + 'px',
                            height: config[size].height + 'px'
                        });
                });
            };

            const applyStylesLater = () => {
                $window.requestAnimationFrame(applyStyles, el);
            };

            const resizeHandler = () => {
                applyStylesLater();
            };

            const getParent = () => {
                return element.parent()[0];
            };

            const unwatchCollection = scope.$watchCollection(() => getChildren(), applyStylesLater);

            scope.$on('$destroy', () => {
                unwatchCollection();
                $window.removeResizeListener(getParent(), resizeHandler);
            });

            $window.addResizeListener(getParent(), resizeHandler);

        }
    };
}];
},{}],
"106":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input) {
        if (!input) {
            return input;
        }

        var date = new Date();
        var month = 'января,февраля,марта,апреля,мая,июня,июля,августа,сентября,октября,ноября,декабря'.split(',');
        return input + ' ' + date.getDate() + ' ' + month[date.getMonth()];
    };
};
},{}],
"107":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["tileFactory", function(tileFactory) {
    return function(items, minCount) {
        var newItems = items ? items.slice(0) : [];

        while (newItems.length < minCount) {
            newItems.push(tileFactory.create({ type: 'blank' }));
        }

        return newItems;
    };
}];
},{}],
"108":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input) {
        if (!input) {
            return input;
        }

        return `url(${decodeURIComponent(input)})`;
    };
};
},{}],
"109":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input) {
        if (!input) {
            return input;
        }

        return input.substr(0, 1).toUpperCase().concat(input.substr(1));
    };
};
},{}],
"110":[function(require,module,exports){
"use strict";

// Favicons from the browser's own favicon cache (Manifest V3 "favicon" permission) - no network.
module.exports = function() {
    return function(input) {
        return (chrome.runtime.getURL('').indexOf('moz-extension:') === 0 ? (function(u) { try { return new URL(u).origin + '/favicon.ico'; } catch (e) { return ''; } })(input || '') : chrome.runtime.getURL('/_favicon/?size=32&pageUrl=' + encodeURIComponent(input || '')));
    };
};
}
,{}],
"111":[function(require,module,exports){
"use strict";

module.exports = function() {
    var MAX_LENGTH = 7;

    function compact(numberStr, precision) {
        var tempStr = Number(numberStr).toPrecision(precision);

        if (tempStr.length > MAX_LENGTH && precision > 1) {
            tempStr = compact(numberStr, precision - 1);
        }

        return tempStr;
    }

    return function(value) {
        value = Number(value).toFixed(2);
        if (value.length > MAX_LENGTH) {
            value = compact(value, MAX_LENGTH-1);
        }
        return value;
    };
};
},{}],
"112":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$sce", function($sce) {
    function escapeHtml(str) {
        return String(str === undefined || str === null ? '' : str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function formatSuggestText(text, query) {
        text = escapeHtml(text);
        query = escapeHtml(query);
        var startIndex = text.indexOf(query);
        if (startIndex !== 0) {
            return $sce.trustAsHtml('<strong>' + text + '</strong>');
        }

        var differentPart = text.slice(query.length);

        return $sce.trustAsHtml(query + '<strong>' + differentPart + '</strong>');
    }

    function formatSiteSuggestText(text, query) {
        text = escapeHtml(text);
        query = escapeHtml(query);
        var startIndex = text.indexOf(query);
        if (startIndex < 0) {
            return $sce.trustAsHtml(text);
        }
        var endIndex = startIndex + query.length;

        var firstPart = text.slice(0, startIndex);
        var secondPart = query;
        var thirdPart = text.slice(endIndex);

        return $sce.trustAsHtml(firstPart + '<strong>' + secondPart + '</strong>' + thirdPart);
    }


    return function(text, query, invert) {
        return invert ? formatSiteSuggestText(text, query) : formatSuggestText(text, query);
    };
}];
},{}],
"113":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(value) {
        return value + '°';
    };
};
},{}],
"114":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input) {
        var subdomains = input.split('.');
        var count = subdomains.length;

        if (count === 2) {
            return subdomains[0];
        }

        return input;
    };
};
},{}],
"115":[function(require,module,exports){
"use strict";

var urlUtils = require('../../common/utils/url-utils');

module.exports = function() {
    return urlUtils.getHostname.bind(urlUtils);
};
},{"../../common/utils/url-utils":271}],
"116":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$sce", function($sce) {
    return function(input) {
        if (input === undefined) {
            return '';
        }

        return String(input).replace(/‐|-/gi, '\u2011').trim();
    };
}];

},{}],
"117":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$sce", function($sce) {
    return function(input, simple) {
        if (!input) {
            return '';
        }

        var nbsp = '\u00a0';
        // Текст приходит в том числе с сайтов (название плитки) — сначала экранируем HTML
        input = String(input).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

        if (simple === true) {
            return $sce.trustAsHtml(input.trim().replace(/\s+/gi, nbsp));
        }

        return $sce.trustAsHtml(input
            .trim()
            //nbsp before any type of hyphen
            .replace(/(( )(‐|\-|‒|–|—|―))/gi, nbsp + '$3')
            //nbsp before russian etcetera abbreviation
            .replace(/(\s(и)\s(т.)(\s?)(д.|п.))/gi, function(match, p1, p2, p3, p4, p5) {
                var spaceReplacer = p4 === ' ' ? nbsp : p4;
                return nbsp + p2 + nbsp + p3 + spaceReplacer + p5;
            })
            //nbsp after all short words(less then 4 letters) situated after 8 position in string
            .replace(/((\s|^)([^‐\-‒–—―\d\s]{1,3})(?=\s))/gi, function(match, p1, p2, p3, offset) {
                return offset > 7 ? p2 + p3 + nbsp : p1;
            })
            //nbsp after all numbers
            .replace(/((\s|^|-)(\d+[,.]\d+|\d+)(?=\s))/gi, '$2$3' + nbsp)
            //if nbsp and space are nearby - replace it by only nbsp
            .replace(/\u00a0\s+|\s+\u00a0/g, nbsp));
    };
}];
},{}],
"118":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$sce", function($sce) {
    return function(input) {
        if (input == null) {
            return '';
        }

        return String(input).replace('.', '.\u200b').trim();
    };
}];
},{}],
"119":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(count) {
        return count > 99 ? '99+' : count;
    };
};
},{}],
"120":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(activeIndex, guidesLength) {
        return (activeIndex + 1) + ' из ' + guidesLength;
    };
};
},{}],
"121":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input) {
        return input.replace(/<br>/gi, ' ');
    };
};
},{}],
"122":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input) {
        if (input == null) {
            return '';
        }

        var parts = input.split('.').slice(0, -1);

        if (parts.length < 1) {
            return input;
        }

        return parts.join('.');
    };
};
},{}],
"123":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$sce", function($sce) {
    return function(input) {
        if (input === undefined) {
            return '';
        }

        return $sce.trustAsHtml(input.trim());
    };
}];
},{}],
"124":[function(require,module,exports){
"use strict";

var SHORT = 16;
var LONG = 45;

module.exports = function() {
    return function(input) {
        if (!input) {
            return input;
        }

        var words = input.split(' ').length;
        var length;

        if (words === 1) {
            length = SHORT;
        } else {
            length = LONG;
        }

        if (input.length < length) {
            return input;
        }

        return input.substr(0, length).concat('...');
    };
};
},{}],
"125":[function(require,module,exports){
"use strict";

module.exports = function() {
    return function(input, length) {
        if (!input || input.length < length) {
            return input;
        }

        return input.substr(0, length - 3).concat('...');
    };
};
},{}],
"126":[function(require,module,exports){
"use strict";

function chooseCorrectFormOfWordByRelatedNumber(number, forms) {
    var modulo = number % 10;

    if ((number >= 11 && number <= 20) || [0, 5, 6, 7, 8, 9].indexOf(modulo) !== -1) {
        return forms.common;
    }

    if ([2, 3, 4].indexOf(modulo) !== -1) {
        return forms.rare;
    }

    if (modulo === 1) {
        return forms.unique;
    }
}

module.exports = function() {
    return function (value, type) {

        switch (type) {
            case 'days':
                return chooseCorrectFormOfWordByRelatedNumber(value, {
                    common: 'дней',
                    rare: 'дня',
                    unique: 'день'
                });
            case 'hours':
                return chooseCorrectFormOfWordByRelatedNumber(value, {
                    common: 'часов',
                    rare: 'часа',
                    unique: 'час'
                });
            case 'minutes':
                return chooseCorrectFormOfWordByRelatedNumber(value, {
                    common: 'минут',
                    rare: 'минуты',
                    unique: 'минута'
                });
        }

    };
};
},{}],
"127":[function(require,module,exports){
"use strict";

var polyfills = require('../common/utils/polyfills');
polyfills.array();
polyfills.string();
polyfills.object();
polyfills.canvas();

angular.module('boards', [ 'messaging', 'site' ])
    .factory('Board', require('./models/boards/board'))
    .factory('BoardsList', require('./models/boards/boards-list'))
    .factory('boardsService', require('./services/boards/boards-service'))
    .factory('gridUtils', require('./services/boards/grid-utils'))
    .factory('switchZoneService', require('./services/boards/switch-zone-service'))
    .provider('tileLayoutConfig', require('./services/boards/tile-layout-config'))
    .factory('tileLayoutService', require('./services/boards/tile-layout-service'))
    .directive('tileLayout', require('./directives/boards/tile-layout'))
    .directive('grid', require('./directives/boards/grid'))
    .directive('switchZone', require('./directives/boards/switch-zone'))
    .directive('boardSwitcher', require('./directives/boards/board-switcher'))
    .directive('boardsList', require('./directives/boards/boards-list'))
    .config([ 'tileLayoutConfigProvider', function(tileLayoutConfigProvider) {
        tileLayoutConfigProvider.configMap({
            'only screen and (max-width: 1279px), (max-height: 600px)': {
                large: { width: 196, height: 145 },
                medium: { width: 196, height: 93 },
                small: { width: 93, height: 93 },
                hintSize: { width: 125, height: 125 },
                themes: { count: 9, width: 84 }
            },
            'only screen and (min-width: 1280px) and (min-height: 601px)': {
                large: { width: 230, height: 170 },
                medium: { width: 230, height: 110 },
                small: { width: 110, height: 110 },
                hintSize: { width: 155, height: 155 },
                themes: { count: 10, width: 100 }
            },
            'only screen and (min-width: 1440px) and (min-height: 661px)': {
                large: { width: 258, height: 191 },
                medium: { width: 258, height: 124 },
                small: { width: 124, height: 124 },
                hintSize: { width: 165, height: 165 },
                themes: { count: 11, width: 100 }
            },
            'only screen and (min-width: 1600px) and (min-height: 717px)': {
                large: { width: 280, height: 208 },
                medium: { width: 280, height: 135 },
                small: { width: 135, height: 135 },
                hintSize: { width: 180, height: 180 },
                themes: { count: 12, width: 100 }
            },
            'only screen and (min-width: 1920px) and (min-height: 831px)': {
                large: { width: 330, height: 245 },
                medium: { width: 330, height: 160 },
                small: { width: 160, height: 160 },
                hintSize: { width: 190, height: 190 },
                themes: { count: 14, width: 100 }
            }
        });
    } ]);

angular.module('tiles', [])
    .factory('emailboxFactory', require('./services/tiles/emailbox-factory'))
    .factory('emailDataService', require('./services/tiles/email-data-service'))
    .factory('emailService', require('./services/tiles/email-service'))
    .factory('mailCheckerService', require('./services/tiles/mail-checker-service'))
    .factory('currencyService', require('./services/tiles/currency-service'))
    .factory('weatherService', require('./services/tiles/weather-service'))
    .factory('horoService', require('./services/tiles/horo-service'))
    .factory('customTileDataService', require('./services/tiles/custom-tile-data-service'))
    .factory('gamesShowcaseService', require('./services/tiles/games-showcase-service'))
    .factory('showcaseFactory', require('./services/tiles/showcase-factory'))
    .factory('mediaService', require('./services/tiles/media-service'))
    .component('tileControls', require('./directives/tiles/tile-controls'))
    .component('emailTile', require('./directives/tiles/email-tile'))
    .component('musicTile', require('./directives/tiles/music-tile'))
    .component('currencyTile', require('./directives/tiles/currency-tile'))
    .component('weatherTile', require('./directives/tiles/weather-tile'))
    .component('horoTile', require('./directives/tiles/horo-tile'))
    .component('contentTile', require('./directives/tiles/content-tile'))
    .component('showcaseTile', require('./directives/tiles/showcase-tile'))
    .component('siteTile', require('./directives/tiles/site-tile'))
    .component('mediaTile', require('./directives/tiles/media-tile'))
    .directive('tileComponent', require('./directives/tiles/tile-component'))
    .directive('restoreBlock', require('./directives/popups/restore-block'))
    .directive('mediaItems', require('./directives/tiles/tile-additions/media-items'));

angular.module('add-tile', [])
    .component('addTileButton', require('./directives/add-tile/add-tile-button'))
    .component('addTileModal', require('./directives/add-tile/add-tile-modal-new'))
    .directive('confirmTileAddBlock', require('./directives/popups/confirm-tile-add'))
    .factory('recentSitesService', require('./services/add-tile/recent-sites-service'))
    .factory('widgetService', require('./services/add-tile/widget-service'))
    .factory('searchService', require('./services/add-tile/search-service'));

angular.module('utils', [])
    .directive('hideLoading', require('./directives/body/hide-loading'))
    .directive('pressEnter', require('./directives/utils/press-enter'))
    .directive('customPaste', require('./directives/utils/custom-paste'))
    .directive('customAutofocus', require('./directives/utils/custom-autofocus'))
    .directive('preventBlur', require('./directives/utils/prevent-blur'))
    .directive('bodyEvents', require('./directives/body/body-events'))
    .directive('hintsEvents', require('./directives/body/hints-events'))
    .directive('contentOverlay', require('./directives/overlays/content-overlay'))
    .directive('expandableOverlay', require('./directives/overlays/expandable-overlay'))
    .directive('mutablePlaceholder', require('./directives/utils/mutable-placeholder'))
    .component('dialogWrapper', require('./directives/popups/dialog-wrapper'))
    .directive('fileread', require('./directives/utils/fileread'))
    .factory('LazyFilteredList', require('./models/helpers/lazy-filtered-list'))
    .factory('linkHandler', require('./services/utils/link-handler'))
    .factory('highlightService', require('./services/utils/highlight-service'))
    .factory('guid', require('./services/wrappers/guid-factory'))
    .factory('urlUtils', require('./services/wrappers/url-utils-factory'))
    .factory('arrayUtils', require('./services/wrappers/array-utils-factory'))
    .factory('objectUtils', require('./services/wrappers/object-utils-factory'))
    .factory('colorUtils', require('./services/wrappers/color-utils-factory'))
    .factory('imageUtils', require('./services/wrappers/image-utils-factory'))
    .factory('overlayService', require('./services/utils/overlay-service'))
    .factory('asyncForEach', require('./services/wrappers/async-foreach-factory'))
    .factory('$snap', require('./services/wrappers/snap-factory'))
    .factory('arrayUtils', require('./services/wrappers/array-utils-factory'))
    .factory('urlParamsService', require('./services/utils/url-params-service'))
    .factory('watchService', require('./services/utils/watch-service'))
    .factory('fileSystem', require('./services/wrappers/file-system-factory'))
    .factory('specificValues', require('./services/utils/specific-values-service'))
    .factory('extensionInfo', require('./services/wrappers/extension-info'));

angular.module('drag', [])
    .factory('dragService', require('./services/drag/drag-service'))
    .factory('DragZone', require('./models/drag/drag-zone'))
    .factory('TileDragging', require('./models/drag/tile-dragging'))
    .factory('dragZoneFactory', require('./services/drag/drag-zone-factory'))
    .factory('dragModelFactory', require('./services/drag/drag-model-factory'))
    .directive('dragZoneContainer', require('./directives/drag/drag-zone-container'))
    .directive('dragZone', require('./directives/drag/drag-zone'))
    .directive('draggableTile', require('./directives/drag/draggable-tile'))
    .directive('droppableTile', require('./directives/drag/droppable-tile'))
    .directive('fileDropZone', require('./directives/drag/file-drop-zone'));

angular.module('messaging', [ 'chrome', 'utils' ])
    .factory('messagingService', require('./services/utils/messaging-service'));

angular.module('metrics', [ 'messaging' ])
    .factory('metricService', require('./services/metrics/metrics-service'));

angular.module('site', [])
    .factory('siteImageService', require('./services/tiles/site-image-service'))
    .factory('siteSerializer', require('./services/wrappers/site-serializer'))
    .factory('tileFactory', require('./services/tiles/tile-factory'));

angular.module('csp', [])
    .factory('imageLoader', require('./services/utils/image-loader'))
    .directive('cspSrc', require('./directives/utils/csp-src'));

angular.module('promo', [])
    .factory('promoHelper', require('./services/promo/promo-helper'))
    .factory('promoService', require('./services/promo/promo-service'))
    .factory('promoMetaService', require('./services/promo/promo-meta-service'))
    .factory('promoActionHandler', require('./services/promo/promo-action-handler'))
    .factory('promoMetaService', require('./services/promo/promo-meta-service'))
    .directive('sitePromo', require('./directives/promo/site-promo'))
    .directive('contentPromo', require('./directives/promo/content-promo'))
    .directive('promoBlock', require('./directives/promo/promo-block'))
    .directive('promoContainer', require('./directives/promo/promo-container'));

angular.module('chrome', [])
    .factory('$chrome', require('./services/wrappers/chrome-factory'));

angular.module('chrome-services', [ 'chrome' ])
    .factory('extensionService', require('./services/tiles/extension-service'))
    .factory('tabService', require('./services/utils/tab-service'));

angular.module('rgbaster', [])
    .factory('$rgbaster', require('./services/wrappers/rgbaster'))
    .directive('rgbaster', require('./directives/utils/rgbaster'))
    .directive('bgColor', require('./directives/utils/bg-color'));

angular.module('add-site', [])
    .directive('urlInput', require('./directives/add-tile/url-input'))
    .factory('recommendedSitesService', require('./services/add-tile/recommended-sites-service'))
    .factory('tileStorageFactory', require('./services/add-tile/tile-storage-factory'));

angular.module('widgets-settings', [])
    .component('horoSettings', require('./directives/tiles/tile-additions/horo-settings'))
    .directive('dropdown', require('./directives/tiles/tile-additions/dropdown'))
    .directive('birthdayPicker', require('./directives/tiles/tile-additions/birthday-picker'));

angular.module('suggests', [])
    .factory('Suggest', require('./models/suggests/suggest'))
    .factory('SiteSuggest', require('./models/suggests/site-suggest'))
    .factory('Suggests', require('./models/suggests/suggests'))
    .factory('suggestsFactory', require('./services/search/suggests-factory'))
    .factory('mathService', require('./services/search/math-service'))
    .factory('suggestsService', require('./services/search/suggests-service'))
    .factory('searchSuggestsService', require('./services/search/search-suggests-service'))
    .factory('searchFavoritesService', require('./services/search/search-favorites-service'))
    .factory('searchExampleService', require('./services/search/search-example-service'))
    .component('suggest', require('./directives/search/suggest'))
    .component('siteSuggest', require('./directives/search/site-suggest'))
    //.directive('suggestsList', require('./directives/search/suggests-list'))
    .component('searchForm', require('./directives/search/search-form'))
    .component('searchInput', require('./directives/search/search-input'))
    .component('searchSuggests', require('./directives/search/search-suggests'))
    .directive('suggestsTileLayout', require('./directives/utils/suggests-tile-layout'));

angular.module('guides', [])
    .factory('GuideType', require('./models/guides/guide-type'))
    .factory('GuideRuleType', require('./models/guides/guide-rule-type'))
    .factory('BaseRule', require('./models/guides/rules/base-rule'))
    .factory('CountRule', require('./models/guides/rules/count-rule'))
    .factory('TimeRule', require('./models/guides/rules/time-rule'))
    .factory('BaseGuide', require('./models/guides/base-guide'))
    .factory('HintGuide', require('./models/guides/hint-guide'))
    .factory('OnboardingGuide', require('./models/guides/onboarding-guide'))
    .factory('guideRuleFactory', require('./services/guides/guide-rule-factory'))
    .factory('guideFactory', require('./services/guides/guide-factory'))
    .factory('hintsService', require('./services/guides/hints-service'))
    .factory('hintSerializer', require('./services/guides/hint-serializer'))
    .directive('hintsContainer', require('./directives/guides/hints-container'))
    .directive('onboardingGuide', require('./directives/guides/onboarding-guide'))
    .directive('hintGuide', require('./directives/guides/hint-guide'));

angular.module('themes', [])
    .provider('themesConfig', require('./services/themes/themes-config'))
    .factory('themesService', require('./services/themes/themes-service'))
    .factory('themesImagesLoadService', require('./services/themes/themes-images-load-service'))
    .factory('themesUploadService', require('./services/themes/themes-upload-service'))
    .factory('themeImageService', require('./services/wrappers/theme-image-service'))
    .component('themesContainer', require('./directives/themes/themes-container'))
    .directive('themesPanel', require('./directives/themes/themes-panel'))
    .component('authorBlock', require('./directives/themes/author-block'))
    .component('themePreview', require('./directives/themes/theme-preview'))
    .directive('pageTheme', require('./directives/body/page-theme'))
    .directive('themesOpenButton', require('./directives/themes/themes-open-button'))
    .config([ 'themesConfigProvider', function(themesConfigProvider) {
        themesConfigProvider.configMap({
            'only screen and (min-width: 1024px)': {
                themes: { count: 9, width: 84 }
            },
            'only screen and (min-width: 1280px)': {
                themes: { count: 10, width: 100 }
            },
            'only screen and (min-width: 1440px)': {
                themes: { count: 11, width: 100 }
            },
            'only screen and (min-width: 1600px)': {
                themes: { count: 12, width: 100 }
            },
            'only screen and (min-width: 1920px)': {
                themes: { count: 14, width: 100 }
            }
        });
    } ]);

angular.module('onboarding', [])
    .factory('onboardingService', require('./services/guides/onboarding-service'))
    .factory('onboardingGuidesCreator', require('./services/guides/onboarding-guides-creator'))
    .directive('onboardingHandler', require('./directives/guides/onboarding-handler'))
    .component('onboardingControl', require('./directives/guides/onboarding-control'))
    .component('themesSlide', require('./directives/guides/themes-slide'))
    .component('tilesSlide', require('./directives/guides/tiles-slide'))
    .component('onboarding', require('./directives/guides/onboarding'));

angular.module('filters', [])
    .filter('capitalize', require('./filters/capitalize'))
    .filter('hostname', require('./filters/hostname'))
    .filter('favicon', require('./filters/favicon'))
    .filter('shorten', require('./filters/shorten'))
    .filter('shortenExt', require('./filters/shorten-ext'))
    .filter('formatTitle', require('./filters/format-title'))
    .filter('insertWraps', require('./filters/insert-wraps'))
    .filter('insertNbsp', require('./filters/insert-nbsp'))
    .filter('insertNbHyphen', require('./filters/insert-nb-hyphen'))
    .filter('removeTopDomain', require('./filters/remove-top-domain'))
    .filter('notificationCount', require('./filters/notification-count'))
    .filter('formatTemperature', require('./filters/format-temperature'))
    .filter('formatCurrency', require('./filters/format-currency'))
    .filter('addDate', require('./filters/add-date'))
    .filter('safeHtml', require('./filters/safe-html'))
    .filter('appendPlaceholders', require('./filters/append-placeholders'))
    .filter('formatSuggest', require('./filters/format-suggest'))
    .filter('onboardingProgress', require('./filters/onboarding-progress'))
    .filter('removeBr', require('./filters/remove-br'))
    .filter('bgImage', require('./filters/bg-image'));

angular.module('constants', [ 'chrome' ])
    .factory('appVersion', require('./constants/app-version'))
    .factory('keyCodes', require('./constants/key-codes'));

angular.module('focus', [])
    .directive('focusId', require('./directives/utils/focus-id'))
    .factory('focusService', require('./services/add-tile/focus-service'));


angular.module('menus', [])
    .directive('shortcutMenu', require('./directives/menus/shortcut-menu'));

angular.module('social', [])
    .factory('socialService', require('./services/tiles/social-service'))
    .component('socialTile', require('./directives/tiles/social-tile'));

angular.module('notifications', [])
    .directive('counter', require('./directives/notifications/counter'))
    .directive('notificationsCenter', require('./directives/notifications/notifications-center'))
    .factory('notificationActionHandler', require('./services/notifications/notification-action-handler'))
    .factory('notificationsService', require('./services/notifications/notifications-service'));

angular.module('special', [])
    .factory('specialService', require('./services/special/special-service'))
    .filter('formatCountdown', require('./filters/special/format-countdown'))
    .directive('specialContainer', require('./directives/special/special-container'))
    .directive('specialTile', require('./directives/special/special-tile'))
    .directive('newYearTile', require('./directives/special/ny-tile'))
    .directive('newYearFireworks', require('./directives/special/ny-fireworks'))
    .directive('countdownItem', require('./directives/special/countdown-item'))
    .directive('iframeTile', require('./directives/special/iframe-tile'));

angular.module('presets', [])
    .factory('presetsService', require('./services/presets/presets-service'))
    .factory('presetsDialogService', require('./services/presets/presets-dialog-service'))
    .component('presetsContainer', require('./directives/presets/presets-container'))
    .component('presetPreview', require('./directives/presets/preset-preview'))
    .component('presetsDialog', require('./directives/presets/presets-dialog'));

angular.module('tabbar', [])
    .component('tabBar', require('./directives/tabbar/tabbar'))
    .component('settingsTabBar', require('./directives/tabbar/settings-tabbar'))
    .component('tab', require('./directives/tabbar/tab'));

angular.module('showcase', [])
    .factory('showcaseService', require('./services/showcase/showcase-service'))
    .factory('SelectableComponent', require('./directives/showcase/selectable-component'))
    .factory('selectionManager', require('./services/showcase/selection-manager'))
    .component('paginatedList', require('./directives/showcase/paginated-list'))
    .component('gridList', require('./directives/showcase/grid-list'))
    .component('showcaseRow', require('./directives/showcase/showcase-row'))
    .component('selectableTile', require('./directives/showcase/selectable-tile'))
    .component('selectedTilesPanel', require('./directives/showcase/selected-tiles-panel'))
    .component('gamesShowcase', require('./directives/games/games-showcase'));

angular.module('settings', [])
    .factory('boardsSettingsService', require('./services/settings/boards-settings-service'))
    .component('themesSettings', require('./directives/settings/themes-settings'))
    .component('tilesSettings', require('./directives/settings/tiles-settings'))
    .component('presetsSettings', require('./directives/settings/presets-settings'))
    .component('settingsDialog', require('./directives/settings/settings-dialog'))
    .component('settingsCategories', require('./directives/settings/settings-categories'))
    .factory('widgetSettingsService', require('./services/widgets/widget-settings-service'))
    .component('widgetsSettings', require('./directives/settings/widgets-settings'))
    .component('appearanceSettings', require('./directives/settings/appearance-settings'));

angular.module('svg', [])
    .directive('spinner', require('./directives/svg/spinner'))
    .component('svgContainer', require('./directives/svg/svg-container'))
    .component('checkmark', require('./directives/svg/checkmark'))
    .component('closeIcon', require('./directives/svg/close-icon'));

var app = angular.module('app',
    [
        'angular-page-visibility',
        'ngAnimate',
        'constants',
        'tiles',
        'drag',
        'site',
        'promo',
        'metrics',
        'boards',
        'chrome-services',
        'add-site',
        'widgets-settings',
        'suggests',
        'guides',
        'themes',
        'onboarding',
        'ngDialog',
        'focus',
        'add-tile',
        'menus',
        'filters',
        'rgbaster',
        'csp',
        'special',
        'social',
        'showcase',
        'tabbar',
        'social',
        'notifications',
        'presets',
        'settings',
        'svg'
    ]);

app.config(require('./decorators/window-decorator'));

app.config(["$compileProvider", function($compileProvider) {
    $compileProvider.aHrefSanitizationWhitelist(/^\s*(?:https?|ftps?|mailto|chrome|chrome-extension):/);
    $compileProvider.imgSrcSanitizationWhitelist(/^\s*(?:https?|chrome|blob|chrome-extension):|data:image\//);
}]);

app.config(["$animateProvider", function($animateProvider) {
    const classesArr = [
        'body',
        'recommendations-container',
        'recommendations-repeat',
        'guide-core',
        'promo-tile',
        'restore-block',
        'guide',
        'onboarding',
        'content-overlay',
        'email-button',
        'themes-wrapper',
        'boards-wrapper',
        'boards-panel-preview',
        'board-switcher',
        'board-tiles',
        'special-animate',
        'search-example',
        'suggests-container',
        'notifications-center',
        'counter',
        'themes-error',
        'settings-right',
        //'tile-item'
        'showcase-row',
        'repeat-row',
        'selected-tile-item',
        'page-background-container'
    ];

    $animateProvider.classNameFilter(new RegExp(classesArr.join('|')));
}]);

app.config(['ngDialogProvider', function (ngDialogProvider) {
    ngDialogProvider.setDefaults({
        plain: true,
        showClose: false
    });
}]);

app.run(["$window", "boardsService", function($window, boardsService) {
    $window.onbeforeunload = function() {
        if (boardsService.loaded) {
            boardsService.sync(true);
        }
    };
}]);

app.run(["$rootScope", "presetsDialogService", function($rootScope, presetsDialogService) {
    presetsDialogService.init();
}]);

app.run(["$rootScope", "boardsService", "tileFactory", function($rootScope, boardsService, tileFactory) {
    window.initPultMenu({
        getTile: id => {
            const board = boardsService.boardsList.activeBoard;
            return board && board.tiles.find(tile => String(tile.id) === id && tile.type !== 'blank');
        },
        getTitle: tile => tile.customTitle || (tile.isDomain ? (tile.meta && tile.meta.customTile === true && tile.meta.title) || tile.hostname
            : (tile.meta && tile.meta.title) || tile.title || tile.hostname),
        save: (tile, title, url) => $rootScope.$apply(() => {
            const tiles = boardsService.boardsList.activeBoard.tiles;
            const index = tiles.indexOf(tile);
            if (index === -1) { return; }
            const source = url === tile.url ? tile.json() : { type: 'site', url: url, title: title };
            source.customTitle = title;
            tiles.splice(index, 1, tileFactory.create(source));
            boardsService.sync();
        }),
        remove: tile => $rootScope.$apply(() => {
            boardsService.removeTile(tile);
            boardsService.sync();
        })
    });
}]);

app.run(["$rootScope", "appVersion", function($rootScope, appVersion) {
    $rootScope.appVersion = appVersion;
}]);

},{"../common/utils/polyfills":268,"./constants/app-version":1,"./constants/key-codes":2,"./decorators/window-decorator":3,"./directives/add-tile/add-tile-button":4,"./directives/add-tile/add-tile-modal-new":5,"./directives/add-tile/url-input":6,"./directives/boards/board-switcher":7,"./directives/boards/boards-list":8,"./directives/boards/grid":9,"./directives/boards/switch-zone":10,"./directives/boards/tile-layout":11,"./directives/body/body-events":12,"./directives/body/hide-loading":13,"./directives/body/hints-events":14,"./directives/body/page-theme":15,"./directives/drag/drag-zone":17,"./directives/drag/drag-zone-container":16,"./directives/drag/draggable-tile":18,"./directives/drag/droppable-tile":19,"./directives/drag/file-drop-zone":20,"./directives/games/games-showcase":21,"./directives/guides/hint-guide":22,"./directives/guides/hints-container":23,"./directives/guides/onboarding":27,"./directives/guides/onboarding-control":24,"./directives/guides/onboarding-guide":25,"./directives/guides/onboarding-handler":26,"./directives/guides/themes-slide":28,"./directives/guides/tiles-slide":29,"./directives/menus/shortcut-menu":30,"./directives/notifications/counter":31,"./directives/notifications/notifications-center":32,"./directives/overlays/content-overlay":33,"./directives/overlays/expandable-overlay":34,"./directives/popups/confirm-tile-add":35,"./directives/popups/dialog-wrapper":36,"./directives/popups/restore-block":37,"./directives/presets/preset-preview":38,"./directives/presets/presets-container":39,"./directives/presets/presets-dialog":40,"./directives/promo/content-promo":41,"./directives/promo/promo-block":42,"./directives/promo/promo-container":43,"./directives/promo/site-promo":44,"./directives/search/search-form":45,"./directives/search/search-input":46,"./directives/search/search-suggests":47,"./directives/search/site-suggest":48,"./directives/search/suggest":49,"./directives/settings/presets-settings":50,"./directives/settings/settings-categories":51,"./directives/settings/settings-dialog":52,"./directives/settings/themes-settings":53,"./directives/settings/tiles-settings":54,"./directives/showcase/grid-list":55,"./directives/showcase/paginated-list":56,"./directives/showcase/selectable-component":57,"./directives/showcase/selectable-tile":58,"./directives/showcase/selected-tiles-panel":59,"./directives/showcase/showcase-row":60,"./directives/special/countdown-item":61,"./directives/special/iframe-tile":62,"./directives/special/ny-fireworks":63,"./directives/special/ny-tile":64,"./directives/special/special-container":65,"./directives/special/special-tile":66,"./directives/svg/checkmark":67,"./directives/svg/close-icon":68,"./directives/svg/spinner":69,"./directives/svg/svg-container":70,"./directives/tabbar/settings-tabbar":71,"./directives/tabbar/tab":72,"./directives/tabbar/tabbar":73,"./directives/themes/author-block":74,"./directives/themes/theme-preview":75,"./directives/themes/themes-container":76,"./directives/themes/themes-open-button":77,"./directives/themes/themes-panel":78,"./directives/tiles/content-tile":79,"./directives/tiles/currency-tile":80,"./directives/tiles/email-tile":81,"./directives/tiles/horo-tile":82,"./directives/tiles/media-tile":83,"./directives/tiles/music-tile":84,"./directives/tiles/showcase-tile":85,"./directives/tiles/site-tile":86,"./directives/tiles/social-tile":87,"./directives/tiles/tile-additions/birthday-picker":88,"./directives/tiles/tile-additions/dropdown":89,"./directives/tiles/tile-additions/horo-settings":90,"./directives/tiles/tile-additions/media-items":91,"./directives/tiles/tile-component":92,"./directives/tiles/tile-controls":93,"./directives/tiles/weather-tile":94,"./directives/utils/bg-color":95,"./directives/utils/csp-src":96,"./directives/utils/custom-autofocus":97,"./directives/utils/custom-paste":98,"./directives/utils/fileread":99,"./directives/utils/focus-id":100,"./directives/utils/mutable-placeholder":101,"./directives/utils/press-enter":102,"./directives/utils/prevent-blur":103,"./directives/utils/rgbaster":104,"./directives/utils/suggests-tile-layout":105,"./filters/add-date":106,"./filters/append-placeholders":107,"./filters/bg-image":108,"./filters/capitalize":109,"./filters/favicon":110,"./filters/format-currency":111,"./filters/format-suggest":112,"./filters/format-temperature":113,"./filters/format-title":114,"./filters/hostname":115,"./filters/insert-nb-hyphen":116,"./filters/insert-nbsp":117,"./filters/insert-wraps":118,"./filters/notification-count":119,"./filters/onboarding-progress":120,"./filters/remove-br":121,"./filters/remove-top-domain":122,"./filters/safe-html":123,"./filters/shorten":125,"./filters/shorten-ext":124,"./filters/special/format-countdown":126,"./models/boards/board":128,"./models/boards/boards-list":129,"./models/drag/drag-zone":130,"./models/drag/tile-dragging":131,"./models/guides/base-guide":132,"./models/guides/guide-rule-type":133,"./models/guides/guide-type":134,"./models/guides/hint-guide":135,"./models/guides/onboarding-guide":136,"./models/guides/rules/base-rule":137,"./models/guides/rules/count-rule":138,"./models/guides/rules/time-rule":139,"./models/helpers/lazy-filtered-list":140,"./models/suggests/site-suggest":141,"./models/suggests/suggest":142,"./models/suggests/suggests":143,"./services/add-tile/focus-service":144,"./services/add-tile/recent-sites-service":145,"./services/add-tile/recommended-sites-service":146,"./services/add-tile/search-service":147,"./services/add-tile/tile-storage-factory":148,"./services/add-tile/widget-service":149,"./services/boards/boards-service":150,"./services/boards/grid-utils":151,"./services/boards/switch-zone-service":152,"./services/boards/tile-layout-config":153,"./services/boards/tile-layout-service":154,"./services/drag/drag-model-factory":155,"./services/drag/drag-service":156,"./services/drag/drag-zone-factory":157,"./services/guides/guide-factory":158,"./services/guides/guide-rule-factory":159,"./services/guides/hint-serializer":160,"./services/guides/hints-service":161,"./services/guides/onboarding-guides-creator":162,"./services/guides/onboarding-service":163,"./services/metrics/metrics-service":164,"./services/notifications/notification-action-handler":165,"./services/notifications/notifications-service":166,"./services/presets/presets-dialog-service":167,"./services/presets/presets-service":168,"./services/promo/promo-action-handler":169,"./services/promo/promo-helper":170,"./services/promo/promo-meta-service":171,"./services/promo/promo-service":172,"./services/search/math-service":173,"./services/search/search-example-service":174,"./services/search/search-favorites-service":175,"./services/search/search-suggests-service":176,"./services/search/suggests-factory":177,"./services/search/suggests-service":178,"./services/settings/boards-settings-service":179,"./services/showcase/selection-manager":180,"./services/showcase/showcase-service":181,"./services/special/special-service":182,"./services/themes/themes-config":183,"./services/themes/themes-images-load-service":184,"./services/themes/themes-service":185,"./services/themes/themes-upload-service":186,"./services/tiles/currency-service":187,"./services/tiles/custom-tile-data-service":188,"./services/tiles/email-data-service":189,"./services/tiles/email-service":190,"./services/tiles/emailbox-factory":191,"./services/tiles/extension-service":192,"./services/tiles/games-showcase-service":193,"./services/tiles/horo-service":194,"./services/tiles/mail-checker-service":195,"./services/tiles/media-service":196,"./services/tiles/showcase-factory":197,"./services/tiles/site-image-service":198,"./services/tiles/social-service":199,"./services/tiles/tile-factory":200,"./services/tiles/weather-service":201,"./services/utils/highlight-service":202,"./services/utils/image-loader":203,"./services/utils/link-handler":204,"./services/utils/messaging-service":205,"./services/utils/overlay-service":206,"./services/utils/specific-values-service":207,"./services/utils/tab-service":208,"./services/utils/url-params-service":209,"./services/utils/watch-service":210,"./services/wrappers/array-utils-factory":211,"./services/wrappers/async-foreach-factory":212,"./services/wrappers/chrome-factory":213,"./services/wrappers/color-utils-factory":214,"./services/wrappers/extension-info":215,"./services/wrappers/file-system-factory":216,"./services/wrappers/guid-factory":217,"./services/wrappers/image-utils-factory":218,"./services/wrappers/object-utils-factory":219,"./services/wrappers/rgbaster":220,"./services/wrappers/site-serializer":221,"./services/wrappers/snap-factory":222,"./services/wrappers/theme-image-service":223,"./services/wrappers/url-utils-factory":224,"./services/widgets/widget-settings-service":900,"./directives/settings/widgets-settings":901,"./directives/settings/appearance-settings":902}],
"128":[function(require,module,exports){
"use strict";

var TileType = require('../../../common/models/tile-type');

module.exports = /*@ngInject*/ ["$q", "$chrome", "$window", "boardsSettingsService", "tileFactory", "siteSerializer", "urlUtils", "objectUtils", function($q, $chrome, $window, boardsSettingsService,
                                        tileFactory, siteSerializer, urlUtils, objectUtils) {

    class Board {
        constructor(source) {
            source = source || { };
            this._tiles = siteSerializer.deserialize(source.tiles || [ ]);
            this._maxCount = boardsSettingsService.maxTilesCount || 24;
            void 0;
        }

        get tiles() {
            return this._tiles;
        }

        get displayedTiles() {
            return this._tiles;
        }

        get isFull() {
            return this._tiles.length >= this._maxCount;
        }

        get isEmpty() {
            return this._tiles.length === 0;
        }

        get tilesCount() {
            return this._tiles.length;
        }

        contains(tile) {
            return this._tiles.indexOf(tile) !== -1;
        }

        indexOf(tile) {
            return this._tiles.findIndex(item => item.id === tile.id);
        }

        add(tile, addIndex) {
            if (!this.isFull) {
                if (addIndex !== undefined) {
                    this._tiles.splice(addIndex, 0, tile);
                } else {
                    this._tiles.push(tile);
                }
                return true;
            }

            return false;
        }

        addMany(tiles) {
            let addedCount = 0;

            tiles.forEach(tile => {
                const isAdded = this.add(tile);
                if (isAdded) {
                    addedCount++;
                }
            });

            return addedCount > 0;
        }

        remove(tile) {
            this._tiles.splice(this.indexOf(tile), 1);
            return this;
        }

        cutByIndex(index) {
            return this._tiles.splice(index, 1)[0];
        }

        sort(oldIndex, newIndex) {
            this._tiles.splice(newIndex, 0, this._tiles.splice(oldIndex, 1)[0]);
            return this;
        }

        filterSites(sites) {
            if (!sites) {
                return [ ];
            }

            const userSites = Array.isArray(sites) ? sites : [ sites ];

            return userSites.filter(userSite => {
                const userSiteUrl = userSite.url;
                const userSiteHostname = urlUtils.getHostname(userSiteUrl);
                const userSiteIsDomain = urlUtils.isDomain(userSiteUrl);
                const userSiteType =
                    userSite.type === TileType.PROMO ?
                        (userSite.src.type || TileType.SITE) :
                        userSite.type;

                return !this._tiles.some(tile => {
                    return tile.compare({
                        url: userSiteUrl,
                        hostname: userSiteHostname,
                        isDomain: userSiteIsDomain,
                        type: userSiteType,
                        id: userSite.id,
                        tile: userSite
                    });
                });
            });
        }

        findTileBySource(source) {
            const sourceUrl = source.url;
            const sourceHostname = urlUtils.getHostname(sourceUrl);
            const sourceIsDomain = urlUtils.isDomain(sourceUrl);
            const sourceType =
                source.type === TileType.PROMO ?
                    (source.src.type || TileType.SITE) :
                    source.type;

            return this._tiles.find(tile => {
                return tile.compare({
                    url: sourceUrl,
                    hostname: sourceHostname,
                    isDomain: sourceIsDomain,
                    type: sourceType,
                    id: source.id,
                    tile: source
                });
            });
        }

        getTileIdByUrl(url) {
            const userSiteUrl = urlUtils.createCorrectUrl(url);
            const userSiteHostname = urlUtils.getHostname(userSiteUrl);
            const userSiteIsDomain = urlUtils.isDomain(userSiteUrl);

            const targetTile = this._tiles.find(tile => {
                if (tile.type === TileType.SITE && userSiteUrl != null) {
                    const tileUrl = tile.url;
                    const tileIsDomain = urlUtils.isDomain(tileUrl);
                    const tileHostname = urlUtils.getHostname(tileUrl);

                    if (userSiteIsDomain && tileIsDomain) {
                        return tileHostname === userSiteHostname;
                    }

                    return urlUtils.compare(tileUrl, userSiteUrl);
                } else {
                    return false;
                }
            });

            return targetTile ? targetTile.id : undefined;
        }

        serialize() {
            return {
                tiles: siteSerializer.serialize(this._tiles)
            };
        }
    }

    return Board;
}];
},{"../../../common/models/tile-type":248}],
"129":[function(require,module,exports){
"use strict";

const tileConstants = require('../../../common/models/tile-constants');
const MAX_BOARDS_COUNT = tileConstants.MAX_BOARDS_COUNT;
const MAX_TILES_COUNT = tileConstants.MAX_TILES_COUNT;
const ABSOLUTELY_MAX_TILES_COUNT = tileConstants.ABSOLUTELY_MAX_TILES_COUNT;

module.exports = /*@ngInject*/ ["Board", "objectUtils", "boardsSettingsService", function(Board, objectUtils, boardsSettingsService) {

    class BoardsList {
        constructor(source) {
            source = source || { };
            const boards = Array.isArray(source.boards) ? source.boards : [];
            this._boards = boards.map(board => new Board(board));
            this.recalculateBoards();
            this._visibleBoards = [];
        }

        resetBoards(boards) {
            boards = Array.isArray(boards) ? boards : [];

            this._boards = boards.map(board => new Board(board));
            this._visibleBoards = [];
        }

        get activeBoard() {
            return this._boards[boardsSettingsService.activeBoardIndex];
        }

        get activeBoardTilesCount() {
            return this.activeBoard.tilesCount;
        }

        get boardsCount() {
            return this._boards.length;
        }

        get allTilesCount() {
            return this._boards.reduce((prev, currBoard) => {
                return prev + currBoard.tilesCount;
            }, 0);
        }

        get hasNoPlaceToAdd() {
            return this.boardsCount >= MAX_BOARDS_COUNT && this.activeBoard.isFull && !this.hasFreeSpaceOnTheRight();
        }

        get isEmpty() {
            const noBoards = this.boardsCount === 0;
            const noTilesOnSingleBoard = this.boardsCount === 1 && this._boards[0].tilesCount === 0;

            return noBoards || noTilesOnSingleBoard;
        }

        get visibleBoards() {
            const activeBoardIndex = boardsSettingsService.activeBoardIndex;
            this._visibleBoards = new Array(this.boardsCount);
            this._visibleBoards[activeBoardIndex] = this._boards[activeBoardIndex];
            //this._visibleBoards = this._visibleBoards.slice(0, this.boardsCount);
            return this._visibleBoards;
        }

        isCorrectIndex(index) {
            return Number.isInteger(index) && index >= 0 && index < this.boardsCount;
        }

        getBoard(index) {
            return this._boards[index];
        }

        findBoardIndex(condition) {
            return this._boards.findIndex(condition);
        }

        reduce(fn, initial) {
            return this._boards.reduce(fn, initial);
        }

        getAllTiles() {
            return this._boards.reduce((prev, currBoard) => {
                return prev.concat(currBoard.tiles);
            }, []);
        }

        addTileToNewBoard(tile) {
            this.addBoards([{ tiles: [] }]);

            const lastIndex = this.boardsCount - 1;
            this.getBoard(lastIndex).add(tile);
            boardsSettingsService.setActiveBoardIndex(lastIndex, this.boardsCount);

            return true;
        }

        addTile(tile, options) {
            options = options || {};

            const boardIndex = options.boardIndex;
            const tileIndex = options.tileIndex;

            if (this.boardsCount === 0 || boardIndex >= this.boardsCount) {
                return this.addTileToNewBoard(tile);
            }

            const boardToAdd = this.getBoard(boardIndex) || this.activeBoard;

            if (!boardToAdd.isFull) {
                return boardToAdd.add(tile, tileIndex);
            }

            const boardWithFreeSpaceIndex = this.findBoardWithFreeSpaceOnTheRight();

            if (boardWithFreeSpaceIndex === undefined) {
                return false;
            }

            if (boardWithFreeSpaceIndex !== this.boardsCount) {
                const isAdded = this.getBoard(boardWithFreeSpaceIndex).add(tile);
                if (isAdded) {
                    boardsSettingsService.setActiveBoardIndex(boardWithFreeSpaceIndex, this.boardsCount);
                }

                return isAdded;
            }

            return this.addTileToNewBoard(tile);
        }

        addBoards(boardsToAdd, index) {
            const newBoards = boardsToAdd.map(board => new Board(board));
            const indexToAdd = index !== undefined ? index : this.boardsCount;

            this._boards.splice.apply(this._boards, [indexToAdd, 0].concat(newBoards));

            if (indexToAdd <= boardsSettingsService.activeBoardIndex) {
                boardsSettingsService.setActiveBoardIndex(boardsSettingsService.activeBoardIndex + newBoards.length, this.boardsCount);
            }
        }

        removeEmptyBoards() {
            let shift = 0;
            const activeBoardIndex = boardsSettingsService.activeBoardIndex;

            this._boards = this._boards.filter((board, index) => {
                if (board.isEmpty && index <= activeBoardIndex) {
                    shift++;
                }

                return !board.isEmpty;
            });

            const newActiveBoardIndex = shift <= activeBoardIndex ? activeBoardIndex - shift : 0;
            boardsSettingsService.setActiveBoardIndex(newActiveBoardIndex, this.boardsCount);
        }

        serializeBoards() {
            return this._boards.map(board => board.serialize());
        }

        hasFreeSpaceOnTheRight() {
            return this.findBoardWithFreeSpaceOnTheRight() !== undefined;
        }

        hasFreeSpaceOnTheLeft() {
            return this.findBoardWithFreeSpaceOnTheLeft() !== undefined;
        }

        findBoardWithFreeSpaceOnTheLeft() {
            const boardWithFreeSpaceIndex = this._boards.slice().reverse().findIndex((board, index) => {
                return index >= this.boardsCount - boardsSettingsService.activeBoardIndex && !board.isFull;
            });

            return boardWithFreeSpaceIndex !== -1 ? (this.boardsCount - boardWithFreeSpaceIndex - 1) : undefined;
        }

        findBoardWithFreeSpaceOnTheRight() {
            const boardWithFreeSpaceIndex = this._boards.findIndex((board, index) => {
                return index > boardsSettingsService.activeBoardIndex && !board.isFull;
            });

            if (boardWithFreeSpaceIndex !== -1) {
                return boardWithFreeSpaceIndex;
            }

            if (this.boardsCount < MAX_BOARDS_COUNT &&
                (this.activeBoard && this.activeBoardTilesCount > 1)) {
                return this.boardsCount;
            }

            return undefined;
        }

        recalculateBoards() {
            const maxTilesCount = boardsSettingsService.maxTilesCount;
            const newBoards = [];
            const oldBoards = this._boards.slice();

            while (oldBoards.length > 0) {
                const oldBoard = oldBoards.shift();

                if (oldBoard.tilesCount <= maxTilesCount) {
                    const newBoard = new Board(oldBoard.serialize());
                    newBoards.push(newBoard);
                } else {
                    const oldBoardTiles = oldBoard.tiles;

                    while (oldBoardTiles.length > 0) {
                        const newBoard = new Board();
                        const tilesForBoard = oldBoardTiles.splice(0, maxTilesCount);
                        newBoard.addMany(tilesForBoard);
                        newBoards.push(newBoard);
                    }
                }
            }

            this._boards = newBoards;

            if (boardsSettingsService.activeBoardIndex >= this.boardsCount) {
                boardsSettingsService.setActiveBoardIndex(this.boardsCount - 1, this.boardsCount);
            }
        }
    }

    return BoardsList;
}];
},{"../../../common/models/tile-constants":247}],
"130":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$snap", function($window, $snap) {

    class DragZone {
        constructor(source) {
            this._zone = angular.element($window.document.querySelector(source.zoneSelector));
            this._surf = $snap(source.svgSelector);
            this._gradient = this._surf.gradient(source.gradient);
            this._calculateGradient = source.calculateGradient;
            this._endingCondition = source.endingCondition;
            this._startingPath = source.path;
            this._endingPath = source.endingPath;
            this._path = this._surf.path(this._startingPath);

            this._path.attr({
                fill: this._gradient
            });

            this._calculateZoneSize = source.calculateZoneSize;
        }

        rerender(x) {
            if (this._endingCondition(x)) {
                return this._path.attr({
                    d: this._endingPath
                }, 50);
            }

            const newGradient = this._surf.gradient(this._calculateGradient(x));

            this._path.attr({
                fill: newGradient
            });

            this._path.attr({
                d: this._startingPath
            }, 50);

            this._gradient.remove();
            this._gradient = newGradient;

            this._zone.css({
                width: this._calculateZoneSize(x) + 'px'
            });
        }

        clear() {
            this._surf.clear();
        }

        show() {
            this._zone.addClass('visible');
        }

        hide() {
            this._zone.removeClass('visible');
        }
    }

    return DragZone;
}];
},{}],
"131":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$timeout", "$rootScope", "dragZoneFactory", "boardsService", "metricService", function($window, $timeout, $rootScope, dragZoneFactory, boardsService, metricService) {

    const ZONE_CLEAR_TIMEOUT = 250;

    class TileDragging {
        constructor() {
            this._leftZone = dragZoneFactory.create('left');
            this._rightZone = dragZoneFactory.create('right');
        }

        onDragXChange(newDragX, oldDragX) {
            const halfWidth = 0.5 * $window.innerWidth;
    
            if (newDragX <= halfWidth) {
                if (oldDragX > halfWidth || oldDragX === undefined) {
                    this._leftZone.show();
                    this._rightZone.hide();
                }

                this._leftZone.rerender(newDragX);
            } else {
                if (oldDragX <= halfWidth || oldDragX === undefined) {
                    this._leftZone.hide();
                    this._rightZone.show();
                    if (boardsService.boardsList.hasFreeSpaceOnTheRight(true)) {
                        $rootScope.$emit('hints:dragTile');
                    }
                }

                this._rightZone.rerender(newDragX);
            }
        }

        onDragFinished(dragData) {
            $timeout(() => {
                this._leftZone.clear();
                this._rightZone.clear();
            }, ZONE_CLEAR_TIMEOUT);

            this._leftZone.hide();
            this._rightZone.hide();

            const samePosition = dragData.initialTileIndex === dragData.tileIndex &&
                dragData.initialBoardIndex === dragData.boardIndex;

            if (!samePosition) {
                metricService.send('tile_moved', [
                    dragData.url,
                    dragData.initialTileIndex,
                    dragData.tileIndex,
                    dragData.initialBoardIndex,
                    dragData.boardIndex
                ]);
            }
        }
    }

    return TileDragging;
}];
},{}],
"132":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["GuideType", "tileLayoutConfig", function(GuideType, tileLayoutConfig) {

    class Guide {
        constructor(source) {
            this._type = source.type || GuideType.DEFAULT;
            this._selector = source.selector;
            this._className = source.className;
            this._description = source.description;
            this._visible = false;
            this._position = {
                width: source.width || 0,
                height: source.height || 0
            };
            this._positioningMode = source.positioningMode; //how element positions relative to target
            this._shift = source.shift;
            this._imgUrl = source.imgUrl;
        }

        get type() {
            return this._type;
        }

        get x() {
            return this._x;
        }

        get y() {
            return this._y;
        }

        get target() {
            return this._target;
        }

        get className() {
            return this._className;
        }

        get description() {
            return this._description;
        }

        get position() {
            const pos = { };
            for (let key in this._position) {
                if (this._position.hasOwnProperty(key)) {
                    pos[key] = Math.round(this._position[key]) + 'px';
                }
            }
            return pos;
        }

        get imgUrl() {
            return this._imgUrl;
        }

        get visible() {
            return this._visible;
        }

        set visible(visibility) {
            this._visible = visibility;
        }

        getTargetCoordinates() {
            return {
                x: this.x,
                y: this.y
            };
        }

        calculateShiftValue() {
            let leftShift,
                topShift;

            switch (this._shift.left.unit) {
                case 'px':
                    leftShift = this._shift.left.value;
                    break;
                case '%':
                    leftShift = this._shift.left.value / 100 * this._position.width;
                    break;
            }

            switch (this._shift.top.unit) {
                case 'px':
                    topShift = this._shift.top.value;
                    break;
                case '%':
                    topShift = this._shift.top.value / 100 * this._position.height;
                    break;
            }

            return {
                left: leftShift,
                top: topShift
            };
        }

        calculateWindowEdgesCorrection() { //only for top and bottom edges
            const topEdge = this._position.top - window.scrollY;
            const bottomEdge = topEdge + this._position.height;
            const innerHeight = window.innerHeight;

            const correction = {
                top: 0
            };

            if (bottomEdge > innerHeight) {
                correction.top = innerHeight - bottomEdge;
            }

            if (topEdge < 0) {
                correction.top = -topEdge;
            }

            return correction;
        }

        setPosition(positioningMode, width, height, x, y) {
            this._target = document.querySelector(this._selector);

            if (positioningMode) {
                this._positioningMode = positioningMode;
            }

            if (width) {
                this._position.width = width;
            }

            if (height) {
                this._position.height = height;
            }

            const boundingRect = this.target.getBoundingClientRect();
            const scrollX = window.scrollX;
            const scrollY = window.scrollY;

            switch (this._positioningMode) {
                case 'center':
                    this._x = scrollX + boundingRect.left + boundingRect.width / 2;
                    this._y = scrollY + boundingRect.top + boundingRect.height / 2;
                    break;
                case 'left':
                    this._x = scrollX + boundingRect.left;
                    this._y = scrollY + boundingRect.top + boundingRect.height / 2;
                    break;
                case 'left-bottom':
                    this._x = scrollX + boundingRect.left;
                    this._y = scrollY + boundingRect.top + boundingRect.height;
                    break;
                case 'right':
                    this._x = scrollX + boundingRect.right;
                    this._y = scrollY + boundingRect.top + boundingRect.height / 2;
                    break;
                case 'right-top':
                    this._x = scrollX + boundingRect.right;
                    this._y = scrollY + boundingRect.top;
                    break;
                case 'right-bottom':
                    this._x = scrollX + boundingRect.right;
                    this._y = scrollY + boundingRect.top + boundingRect.height;
                    break;
                case 'right-left': //to locate guide-block over right side of element
                    this._x = scrollX + boundingRect.right - this._position.width;
                    this._y = scrollY + boundingRect.top + boundingRect.height / 2;
                    break;
                case 'top':
                    this._x = scrollX + boundingRect.left + boundingRect.width / 2;
                    this._y = scrollY + boundingRect.top;
                    break;
            }

            if (x) { this._x = x; }
            if (y) { this._y = y; }

            const shift = this.calculateShiftValue();

            this._position.left = this._x - this._position.width / 2 + shift.left;
            this._position.top = this._y - this._position.height / 2 + shift.top;

            const correction = this.calculateWindowEdgesCorrection();

            this._position.top += correction.top;
        }

        getPositionFromConfig() {
            const config = tileLayoutConfig.getConfig();
            this.setPosition(null, config.hintSize.width, config.hintSize.height);
        }
    }

    return Guide;
}];
},{}],
"133":[function(require,module,exports){
"use strict";

var RuleType = require('../../../common/models/guide-rule-type');

module.exports = /*@ngInject*/ function() {
    return RuleType;
};
},{"../../../common/models/guide-rule-type":238}],
"134":[function(require,module,exports){
"use strict";

var GuideType = require('../../../common/models/guide-type');

module.exports = /*@ngInject*/ function() {
    return GuideType;
};
},{"../../../common/models/guide-type":239}],
"135":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["GuideType", "BaseGuide", "guideRuleFactory", function(GuideType, BaseGuide, guideRuleFactory) {

    class HintGuide extends BaseGuide {
        constructor(source) {
            super(source);

            this._type = GuideType.HINT;
            this._events = source.events;
            this._displayRule = guideRuleFactory.create(Object.assign({}, source.displayRule, {
                displayInfo: source.displayInfo
            }));
            this._disabled = source.disabled || false;
        }

        get events() {
            return this._events;
        }

        disable() {
            this._disabled = true;
        }

        enable() {
            this._disabled = false;
        }

        show() {
            if (this._disabled) {
                return false;
            }

            if (this._displayRule.checkIfShouldBeDisplayed()) {
                this.getPositionFromConfig();
                this.visible = true;
                return true;
            }

            return false;
        }

        hide() {
            this.visible = false;
        }

        json() {
            return {
                type: this._type,
                events: this._events,
                disabled: this._disabled,
                selector: this._selector,
                positioningMode: this._positioningMode,
                width: this._position.width,
                height: this._position.height,
                shift: this._shift,
                className: this._className,
                description: this._description,
                imgUrl: this._imgUrl,
                displayRule: this._displayRule.json(),
                displayInfo: this._displayRule.displayInfo
            };
        }
    }

    return HintGuide;
}];

},{}],
"136":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["GuideType", "BaseGuide", function(GuideType, BaseGuide) {

    class OnboardingGuide extends BaseGuide {
        constructor(source) {
            super(source);

            this._helpTitle = source.helpTitle || '';
            this._helpText = source.helpText || '';
            this._type = GuideType.ONBOARDING;
        }

        get helpTitle() {
            return this._helpTitle;
        }

        get helpText() {
            return this._helpText;
        }
    }

    return OnboardingGuide;
}];

},{}],
"137":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    class Rule {
        constructor(source) {
            this._type = source.type;
            this._data = source.data;
            this._displayInfo = source.displayInfo || Object.assign({}, source.data);
        }

        get displayInfo() {
            return this._displayInfo;
        }

        checkIfShouldBeDisplayed() {

        }

        json() {
            return {
                type: this._type,
                data: this._data
            };
        }
    }

    return Rule;
};
},{}],
"138":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["BaseRule", function(BaseRule) {

    class CountRule extends BaseRule {
        constructor(source) {
            super(source);
        }

        checkIfShouldBeDisplayed() {
            this._displayInfo.currentDisplayCount =
                    this._displayInfo.currentDisplayCount !== undefined ?
                    this._displayInfo.currentDisplayCount :
                    0;

            const should = this._displayInfo.currentDisplayCount < this._data.maxDisplayCount;

            if (should) {
                this._displayInfo.currentDisplayCount++;
            }

            return should;
        }
    }

    return CountRule;
}];
},{}],
"139":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["BaseRule", function(BaseRule) {

    class TimeRule extends BaseRule {
        constructor(source) {
            super(source);
        }

        checkIfShouldBeDisplayed() {
            const currentTime =  Date.now();
            this._displayInfo.createTime = this._displayInfo.createTime || currentTime;

            const should = !this._displayInfo.displayed && (currentTime - this._displayInfo.createTime > this._data.timeUntilDisplay);

            if (should) {
                this._displayInfo.displayed = true;
            }

            return should;
        }
    }

    return TimeRule;
}];
},{}],
"140":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    class LazyFilteredList {
        constructor(source) {
            source = source || {};
            this._items = source.items || [];
            this._filterFn = source.filterFn;
            this._reserveSize = source.reserveSize || 10;
            this._filterStep = source.filterStep || 10;
            this._filteredItems = source.alreadyFiltered ? source.items : [];
            this._allFiltered = source.alreadyFiltered ? true : false;
            this._lastFilteredIndex = 0;
            this.getItemsFromRange(0, 0);
        }

        get rawItems() {
            return this._items;
        }

        get items() {
            return this._filteredItems;
        }

        get itemsCount() {
            return this._filteredItems.length;
        }

        get allFiltered() {
            return this._allFiltered;
        }

        getItemsFromRange(start, end) {
            while (!this._allFiltered && (this._filteredItems.length < end + this._reserveSize)) {
                if (this._lastFilteredIndex > this._items.length) {
                    this._allFiltered = true;
                    continue;
                }

                const filtered = this._filterFn(this._items.slice(this._lastFilteredIndex, this._lastFilteredIndex + this._filterStep));
                this._filteredItems = this._filteredItems.concat(filtered);
                this._lastFilteredIndex += this._filterStep;
            }

            return this._filteredItems.slice(start, end);
        }
    }

    return LazyFilteredList;
};
},{}],
"141":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["Suggest", "urlUtils", function(Suggest, urlUtils) {

    class SiteSuggest extends Suggest {
        constructor(source) {
            super(source);

            this._text = source.text ? urlUtils.getCleanUrl(source.text) : '';
            this._favicon = source.golink ? (chrome.runtime.getURL('').indexOf('moz-extension:') === 0 ? (function(u) { try { return new URL(u).origin + '/favicon.ico'; } catch (e) { return ''; } })(source.golink) : chrome.runtime.getURL('/_favicon/?size=32&pageUrl=' + encodeURIComponent(source.golink))) : '';
            this._description = source.desc || source.site;
            this._link = source.golink;
        }

        get favicon() {
            return this._favicon;
        }

        get description() {
            return this._description;
        }

        get link() {
            return this._link;
        }

        getUrl() {
            return this._link;
        }
    }

    return SiteSuggest;
}];

},{}],
"142":[function(require,module,exports){
"use strict";

const storage = require('../../../common/factory/localstorage-factory')();

module.exports = /*@ngInject*/ ["$q", "specificValues", function($q, specificValues) {

    function formatQuery(text) {
        return encodeURIComponent(text).replace(/%20/g, '+');
    }

    class Suggest {
        constructor(source) {
            this._type = source.type || 'suggest';
            this._text = source.text || '';
            this._query = source.query;
            this._selected = source.selected || false;

            this._params = {
                fr2: source.isQuery ? 'query' : 'suggest',
                q: formatQuery(this._text)
            };
        }

        get type() {
            return this._type;
        }

        get text() {
            return this._text;
        }

        set text(newText) {
            this._text = newText;
            this._params.q = formatQuery(newText);
        }

        get selected() {
            return this._selected;
        }

        set selected(selected) {
            this._selected = selected;
        }

        get query() {
            return this._query;
        }

        getParams() {
            const params = { q: this._params.q };

            const paramsStr = Object.keys(params).reduce((prev, currKey) => {
                return `${prev + currKey}=${params[currKey]}&`;
            }, '');

            return paramsStr.slice(0, -1);
        }

        getUrl() {
            return window.AmigoSearch.searchUrl(this._text);
        }

    }

    return Suggest;
}];
},{"../../../common/factory/localstorage-factory":231}],
"143":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    class Suggests {
        constructor(source) {
            this._items = source.items || [];
            if (this._items.length > 0) {
                this._items[0].selected = true;
            }
        }

        get selectedIndex() {
            return this._items.findIndex(item => item.selected);
        }

        get length() {
            return this._items.length;
        }

        getItem(index) {
            return this._items[index];
        }

        getAllItems() {
            return this._items;
        }

        selectItem(index) {
            this._items[this.selectedIndex].selected = false;
            this._items[index].selected = true;
        }

    }

    return Suggests;
};

},{}],
"144":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    var focusElements = {};

    return {
        clearFocus: function(id) {
            if (!this.has(id)) {
                throw new Error('No element is registered under this id:', id);
            }

            var el = focusElements[id];
            el.blur();
        },
        focus: function(id) {
            if (!this.has(id)) {
                throw new Error('No element is registered under this id:', id);
            }

            var el = focusElements[id];
            el.focus();
        },
        has: function(id) {
            return focusElements.hasOwnProperty(id);
        },
        register: function(id, element) {
            if (focusElements.hasOwnProperty(id)) {
                throw new Error('Another element has already been registered under this id:', id);
            }

            focusElements[id] = element;
        },
        unregister: function(id) {
            focusElements[id] = null;
            delete focusElements[id];
        }
    };
};
},{}],
"145":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$chrome", function($q, $chrome) {
    return {
        getRecentSites: () => {
            return $q(resolve => {
                $chrome.topSites.get(results => resolve(results));
            });
        }
    };
}];
},{}],
"146":[function(require,module,exports){
"use strict";

var SiteArrayBuilder = require('../../../common/utils/site-array-builder');
var strings = require('../../../common/utils/strings');

module.exports = /*@ngInject*/ ["$q", "suggestsService", "siteSerializer", "urlUtils", "messagingService", function($q, suggestsService, siteSerializer, urlUtils, messagingService) {

    function filterSitesByUrl(sites, url) {
        return sites
            .filter(function(site) {
                return site.hostname && site.hostname.includes(url);
            })
            .map(function(site) {
                site.similarity = strings.score(site.hostname, url, 1);
                return site;
            })
            .sort(function(a, b) {
                return a.similarity >= b.similarity ? -1 : 1;
            });
    }



    function suggest(url) {
        return suggestsService
            .request(url)
            .then(convertSuggestedSites)
            .catch(function() {
                return [];
            });
    }

    function searchPredefined(url) {
        return $q.when(filterSitesByUrl(recommendedSites, url));
    }

    function convertSuggestedSites(response) {
        var converted = (response.sites || [ ]).map(function(item) {
            return {
                type: 'site',
                title: item.desc,
                url: item.link
            };
        });

        return siteSerializer.deserialize(converted);
    }

    // Sites from the local browser history matching the query (no network)
    function searchHistory(query) {
        return $q(function(resolve) {
            if (!window.chrome || !chrome.history) {
                return resolve([ ]);
            }

            chrome.history.search({ text: query, maxResults: 200, startTime: 0 }, function(items) {
                var seen = { };
                var sites = (items || [ ])
                    .filter(function(item) { return /^https?:/i.test(item.url); })
                    .sort(function(a, b) { return (b.visitCount || 0) - (a.visitCount || 0); })
                    .map(function(item) {
                        var origin = item.url.replace(/^(https?:\/\/[^\/?#]+).*$/i, '$1');
                        return { type: 'site', title: item.title || urlUtils.getHostname(item.url), url: origin };
                    })
                    .filter(function(site) {
                        var key = urlUtils.getHostname(site.url);
                        if (seen[key]) {
                            return false;
                        }
                        seen[key] = true;
                        return true;
                    })
                    .slice(0, 8);

                resolve(siteSerializer.deserialize(sites));
            });
        });
    }

    // The typed text itself when it looks like a site address
    function typedSite(query) {
        var text = (query || '').trim();

        if (!/^(https?:\/\/)?[^\s\/]+\.[a-z\u0430-\u044f]{2,}(\/\S*)?$/i.test(text) || !urlUtils.isValidUrl(text)) {
            return [ ];
        }

        var url = /^https?:\/\//i.test(text) ? text : 'http://' + text;
        return siteSerializer.deserialize([ { type: 'site', title: urlUtils.getHostname(url), url: url } ]);
    }

    function search(url) {
        return $q.all([ suggest(url), searchPredefined(url), searchHistory(url) ]).then(function(results) {
            var suggestedResults = results[0];
            var jsonResults = results[1];
            var historyResults = results[2];

            return new SiteArrayBuilder()
                .setSource(suggestedResults)
                .filterSiteList(historyResults)
                .prepend(historyResults)
                .filterSiteList(jsonResults)
                .prepend(jsonResults)
                .filterSiteList(typedSite(url))
                .prepend(typedSite(url))
                .build();
        });
    }

    var recommendedSites;

    return {
        getRecommendedSites: function() {
            if (recommendedSites) {
                return Promise.resolve(recommendedSites);
            }

            return messagingService.send({type: 'get_all_recommendations'}).then(function(results) {
                recommendedSites = siteSerializer.deserialize(results);
                return recommendedSites;
            });
        },
        removeFromRecommends: function(site) {
            var siteIndex = recommendedSites.findIndex(function(recSite) {
                return recSite.url === site.url;
            });
            if (siteIndex !== -1) {
                recommendedSites.splice(siteIndex, 1);
            }
        },
        clear: function() {
            recommendedSites = undefined;
        },
        search: search,
        searchPredefined: function(pattern) {
            return searchPredefined(pattern);
        }
    };
}];

},{"../../../common/utils/site-array-builder":269,"../../../common/utils/strings":270}],
"147":[function(require,module,exports){
"use strict";

const strings = require('../../../common/utils/strings');
const arrayUtils = require('../../../common/utils/array');

module.exports = /*@ngInject*/ ["$q", "$cacheFactory", "tileFactory", "suggestsService", "siteSerializer", "urlUtils", "messagingService", function($q, $cacheFactory, tileFactory, suggestsService, siteSerializer, urlUtils, messagingService) {

    const KEY = 'predefined';
    const cache = $cacheFactory('predefined_cache');

    function suggest(url) {
        return suggestsService
            .request(url)
            .then(convertSuggestedSites)
            .catch(function() {
                return [];
            });
    }

    function convertSuggestedSites(response) {
        var converted = (response.sites || [ ]).map(item => {
            return { type: 'site', title: item.desc, url: item.link };
        });

        return siteSerializer.deserialize(converted);
    }

    function getPredefinedSites() {
        let predefined = cache.get(KEY);

        if (predefined) {
            return $q.when(predefined);
        }

        return messagingService.send({ type: 'get_all_recommendations' })
            .then(results => {
                predefined = siteSerializer.deserialize(results);

                cache.put(KEY, predefined);
                return predefined;
            });
    }

    function searchPredefined(term) {
        return getPredefinedSites().then(predefined => {
            return predefined
                .filter(item => item.hostname && item.hostname.includes(term))
                .map(item => {
                    item.similarity = strings.score(item.hostname, term, 1);
                    return item;
                })
                .sort((a, b) => a.similarity >= b.similarity ? -1 : 1);
        });
    }

    return {
        search: function(term) {
            return $q.all([
                suggest(term),
                searchPredefined(term)
            ]).then(results => {
                return results[0].concat(results[1]);
            }).then(results => {
                if (urlUtils.isValidUrl(term)) {
                    return [
                        tileFactory.create({
                            url: urlUtils.createCorrectUrl(term)
                        })
                    ].concat(results);
                }

                return results;
            }).then(results => {
                return results.sort((a, b) => {
                    return a.url < b.url; // HACK Sort results so that https sites go first
                });
            }).then(results => {
                return arrayUtils.uniq(results, item => urlUtils.stripHttpHttps(urlUtils.normalize(item.url)));
            });
        }
    };
}];
},{"../../../common/utils/array":259,"../../../common/utils/strings":270}],
"148":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$cacheFactory", "siteSerializer", "messagingService", function($q, $cacheFactory, siteSerializer, messagingService) {
    function TileStorage(key) {
        this.__key = key;
        this.__cache = $cacheFactory(key);
    }

    TileStorage.prototype = {
        get: function() {
            var self = this;

            var cachedResult = self.__cache.get(self.__key);

            if (cachedResult) {
                return $q.when(cachedResult);
            }

            return messagingService
                .send({ type: this.__key })
                .then(function (data) {
                    return siteSerializer.deserialize(data || []);
                })
                .then(function(data) {
                    self.__cache.put(self.__key, data);
                    return data;
                });
        }
    };

    return {
        create: function(key) {
            return new TileStorage(key);
        }
    };
}];
},{}],
"149":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["messagingService", function(messagingService) {
    return {
        getWidgets: () => {
            return messagingService.send({ type: 'widgets' });
        }
    };
}];
},{}],
"150":[function(require,module,exports){
"use strict";

const tileConstants = require('../../../common/models/tile-constants');
const arrayUtils = require('../../../common/utils/array');
const guid = require('./../../../common/utils/guid');

module.exports = /*@ngInject*/ ["$rootScope", "messagingService", "BoardsList", "$q", "$timeout", "metricService", "boardsSettingsService", function($rootScope, messagingService, BoardsList, $q, $timeout, metricService, boardsSettingsService) {
    let boardsList = { isEmpty: true };
    let loaded = false;

    return {
        get loaded() {
            return loaded;
        },

        get boardsList() {
            return boardsList;
        },

        load() {
            return messagingService.send({ type: 'get_boards' }).then(response => {
                boardsSettingsService.init(response);
                boardsList = new BoardsList(response);
                loaded = true;

                return boardsList;
            });
        },

        sync(noReply) {
            boardsList.removeEmptyBoards();

            if (!noReply) {
                $rootScope.$emit('boards:update');
            }

            return messagingService.send({
                type: 'save_boards',
                boards: boardsList.serializeBoards(),
                noReply: noReply ? true : false
            });
        },

        syncSettings() {
            return messagingService.send({ type: 'save_boards_settings', settings: boardsList.settings });
        },

        choose(index, withMetric) {
            boardsSettingsService.setActiveBoardIndex(index, boardsList.boardsCount).then(() => {
                if (withMetric) {
                    metricService.send('switch', [
                        boardsList.activeBoardTilesCount,
                        boardsList.boardsCount,
                        boardsSettingsService.activeBoardIndex,
                        boardsList.activeBoard.tiles.map(tile => tile.url || tile.title)
                    ]);
                }
            });

            $rootScope.$emit('boards:update');
        },

        chooseNext() {
            return boardsSettingsService.activeBoardIndex >= boardsList.boardsCount - 1 ? this.choose(0, true) : this.choose(boardsSettingsService.activeBoardIndex + 1, true);
        },

        choosePrev() {
            return boardsSettingsService.activeBoardIndex <= 0 ? this.choose(boardsList.boardsCount - 1, true) : this.choose(boardsSettingsService.activeBoardIndex - 1, true);
        },

        addMultipleTiles(tiles) {
            let addedCount = 0;
            const addId = guid();

            tiles.forEach(tile => {
                const isAdded = this.addTile(tile);
                if (isAdded) {
                    addedCount++;

                    metricService.send('tile_added', [
                        tile.url,
                        boardsSettingsService.activeBoardIndex,
                        addId
                    ]);
                }
            });

            return addedCount > 0;
        },

        addTile(tile, options) {
            const isAdded = boardsList.addTile(tile, options);

            if (isAdded) {
                $rootScope.$emit('grid:add');
            }

            return isAdded;
        },

        addTileSilently(tile) {
            const isAdded = this.addTile(tile);

            if (isAdded) {
                messagingService.send({
                    type: 'save_boards',
                    boards: boardsList.serializeBoards(),
                    silently: true
                });
            }

            return isAdded;
        },

        restoreTile(tileInfo) {
            if (tileInfo.wasLastOnBoard) {
                boardsList.addBoards([{ }], tileInfo.boardIndex);
            }

            boardsSettingsService.setActiveBoardIndex(tileInfo.boardIndex, boardsList.boardsCount);

            return this.addTile(tileInfo.tile, {
                tileIndex: tileInfo.tileIndex,
                boardIndex: tileInfo.boardIndex
            });
        },

        removeTile(tile) {
            const activeBoard = boardsList.activeBoard;
            const tileIndex = activeBoard.indexOf(tile);
            const boardIndex = boardsSettingsService.activeBoardIndex;

            activeBoard.remove(tile);

            const wasLastOnBoard = activeBoard.isEmpty ? true : false;

            $rootScope.$emit('grid:remove', { tile, tileIndex, boardIndex, wasLastOnBoard });
        },

        moveTile(oldIndex, newIndex, from, to) {
            const movedTile = boardsList.getBoard(from).cutByIndex(oldIndex);
            if (!movedTile) {
                return false;
            }

            return this.addTile(movedTile, { boardIndex: to, tileIndex: newIndex });
        },

        moveTileToBoardWithFreeSpace(oldTileIndex, oldBoardIndex, direction) {
            const boardWithFreeSpaceIndex = direction === 'next' ?
                boardsList.findBoardWithFreeSpaceOnTheRight() :
                boardsList.findBoardWithFreeSpaceOnTheLeft();

            const newBoardIndex = boardWithFreeSpaceIndex !== undefined ?
                boardWithFreeSpaceIndex :
                boardsSettingsService.activeBoardIndex;

            const newBoard = boardsList.getBoard(newBoardIndex);
            const newTileIndex = newBoard ? newBoard.tilesCount : 0;
            const moved = this.moveTile(oldTileIndex, newTileIndex, oldBoardIndex, newBoardIndex);

            return moved ? { newTileIndex, newBoardIndex } : undefined;
        },

        findTileInfo(src) {
            const boardIndex = boardsList.findBoardIndex(board => board.findTileBySource(src));

            if (boardIndex === -1) {
                return undefined;
            }

            const tile = boardsList.getBoard(boardIndex).findTileBySource(src);

            return {
                boardIndex,
                tileId: tile.id
            };
        },

        filterSites(sites) {
            return boardsList.reduce((prev, board) => board.filterSites(prev), sites);
        },

        removeDraggingOptions() {
            // HACK - to prevent animating beetwen sizeFix and normal state,
            // first remove sizeFix, then (in the next digest cycle) other drag options
            boardsList
                .getAllTiles()
                .forEach(tile => tile.dragOptions.sizeFix = false);

            $timeout(function() {
                boardsList
                    .getAllTiles()
                    .forEach(tile => tile.dragOptions = { });
            });
        }
    };
}];
},{"../../../common/models/tile-constants":247,"../../../common/utils/array":259,"./../../../common/utils/guid":265}],
"151":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    // Новая логика оставлена до лучших времен
    //return {
    //    convertIndex(index, total, max) {
    //        return max - Math.min(total, max) + index;
    //    },
    //    calculateMediumBoxCount(total, max) {
    //        return (total - max) * 3;
    //    },
    //    calculateSmallBoxCount(total, max) {
    //        return (total - max) * 2;
    //    },
    //    calculateLargePosition(index) {
    //        return { row: Math.floor(index / 4), col: index % 4 };
    //    },
    //    calculateMediumPosition(index) {
    //        return { row: Math.floor(index / 4), col: index % 4 };
    //    },
    //    calculateSmallPosition(index) {
    //        return { row: Math.floor(index / 8), col: index % 8 };
    //    },
    //    calculatePositionByMode(mode, index) {
    //        switch(mode) {
    //            case 'small':
    //                return this.calculateSmallPosition(index);
    //            case 'medium':
    //                return this.calculateMediumPosition(index);
    //            case 'large':
    //                return this.calculateLargePosition(index);
    //        }
    //    }
    //};

    return {
        convertIndex: function (index, total, max) {
            return max - Math.min(total, max) + index;
        },
        calculateMediumBoxCount: function (total, max) {
            return (total - max) * 3;
        },
        calculateSmallBoxCount: function (total, max) {
            return (total - max) * 2;
        },
        calculateLargePosition: function (index) {
            return { row: (index % 2), col: Math.floor(index / 2) };
        },
        calculateMediumPosition: function (index) {
            return { row: (index % 3), col: Math.floor(index / 3) };
        },
        calculateSmallPosition: function (index) {
            var row = Math.floor((index % 6) / 2);
            var col = (index % 2) + 2 * (Math.floor(index / 6));

            return {
                row: row,
                col: col
            };
        }
    };
};
},{}],
"152":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    var enabled = true;

    return {
        get enabled() {
            return enabled;
        },
        enable: function() {
            enabled = true;
        },
        disable: function() {
            enabled = false;
        }
    };
};

},{}],
"153":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    var configMap = { };

    this.configMap = function(map) {
        configMap = map;
    };

    this.$get = [ '$window', function($window) {
        return {
            getConfig: function() {
                var matchedSize;

                for (var size in configMap) {
                    if (configMap.hasOwnProperty(size) && $window.matchMedia(size).matches) {
                        matchedSize = configMap[size];
                    }
                }

                if (matchedSize === undefined) {
                    matchedSize = configMap[Object.keys(configMap)[0]];
                }

                return matchedSize;
            }
        };
    } ];
};
},{}],
"154":[function(require,module,exports){
"use strict";

const tilesModes = require('./../../../common/constants/tiles-modes');

module.exports = /*@ngInject*/ ["$window", "tileLayoutConfig", "gridUtils", "boardsSettingsService", function($window, tileLayoutConfig, gridUtils, boardsSettingsService) {
    return {
        getOptions(index, total) {
            const MAX_LARGE_COUNT = tilesModes.large.maxCount;
            const MAX_MEDIUM_COUNT = tilesModes.medium.maxCount;
            const MAX_SMALL_COUNT = tilesModes.small.maxCount;
            const PADDING = 10;

            const config = tileLayoutConfig.getConfig();
            const mode = boardsSettingsService.currentMode;
            const mixMode = boardsSettingsService.currentMode === tilesModes.mix.name;

            function multiplyPositionBy(source, rowSpan, colSpan, padding) {
                return {
                    row: source.row * rowSpan + padding * source.row,
                    col: source.col * colSpan + padding * source.col
                };
            }

            function createLgBox(index) {
                var defaultPosition = gridUtils.calculateLargePosition(index);

                return {
                    cls: 'large',
                    size: config.large,
                    position: multiplyPositionBy(defaultPosition, config.large.height, config.large.width, PADDING)
                };
            }

            function createMdBox(index, total) {
                var defaultPosition = gridUtils.calculateMediumPosition(
                    gridUtils.convertIndex(index, total, MAX_MEDIUM_COUNT)
                );
                //var defaultPosition = gridUtils.calculateMediumPosition(index);

                return {
                    cls: 'medium',
                    size: config.medium,
                    position: multiplyPositionBy(defaultPosition, config.medium.height, config.medium.width, PADDING)
                };
            }

            function createSmBox(index, total) {
                var defaultPosition = gridUtils.calculateSmallPosition(
                    gridUtils.convertIndex(index, total, MAX_SMALL_COUNT)
                );

                return {
                    cls: 'small',
                    size: config.small,
                    position: multiplyPositionBy(defaultPosition, config.small.height, config.small.width, PADDING)
                };
            }

            function createBox(index) {
                var defaultPosition = gridUtils.calculatePositionByMode(mode, index);
                const modeConfig = config[mode];

                return {
                    cls: mode,
                    size: modeConfig,
                    position: multiplyPositionBy(defaultPosition, modeConfig.height, modeConfig.width, PADDING)
                };
            }

            if (!mixMode) {
                return createBox(index);
            }

            if (total < MAX_LARGE_COUNT) {
                return createLgBox(index);
            }

            //if (total <= MAX_MEDIUM_COUNT) {
            //    return createMdBox(index, total);
            //}

            if (total < MAX_MEDIUM_COUNT) {
                var mediumCount = gridUtils.calculateMediumBoxCount(total, MAX_LARGE_COUNT);

                if (index < (total - mediumCount)) {
                    return createLgBox(index);
                }

                return createMdBox(index, total);
            }

            var smallCount = gridUtils.calculateSmallBoxCount(total, MAX_MEDIUM_COUNT);

            if (index < (total - smallCount)) {
                return createMdBox(index, total);
            }

            return createSmBox(index, total);
        }
    };
}];
},{"./../../../common/constants/tiles-modes":229}],
"155":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["TileDragging", function(TileDragging) {
    return {
        create: function (type) {
            var draggingModel;

            switch (type) {
                case 'tile':
                    draggingModel = new TileDragging();
                    break;
            }

            return draggingModel;
        }
    };
}];
},{}],
"156":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$timeout", "dragModelFactory", function($timeout, dragModelFactory) {

    const dragOverSilenceDuration = 200;
    let dragging = false;
    let dragOverEnabled = true;
    let dragX;
    let dragOverTimeout;
    let draggingItemType;
    let dragData = { };
    let draggingModel;

    return {
        get dragging() {
            return dragging;
        },

        get isDragOverEnabled() {
            return dragOverEnabled;
        },

        get dragType() {
            return draggingItemType;
        },

        get dragData() {
            return dragData;
        },

        get dragX() {
            return dragX;
        },

        set dragX(x) {
            draggingModel.onDragXChange(x, dragX);
            dragX = x;
        },

        setDragData(data) {
            dragData = Object.assign({}, dragData, data);
        },

        off() {
            dragging = false;
            dragX = undefined;
            draggingModel.onDragFinished(dragData);
        },

        on(type, data) {
            dragging = true;
            draggingItemType = type;
            dragData = data;
            draggingModel = dragModelFactory.create(type);
        },

        enableDragOver() {
            dragOverEnabled = true;
        },

        disableDragOver(timeout) {
            dragOverEnabled = false;

            $timeout.cancel(dragOverTimeout);

            dragOverTimeout = $timeout(() => {
                dragOverEnabled = true;
            }, timeout || dragOverSilenceDuration);
        }
    };
}];
},{}],
"157":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["DragZone", function(DragZone) {

    var MAX_ZONE_SIZE = 150;

    function createLeftZone() {
        return new DragZone({
            zoneSelector: '.drag-zone:first-child',
            svgSelector: '.drag-zone:first-child > .drag-slider',
            path: 'M 0, 0, h 0, C 0, 290, 150, 350, 150, 500 C 150, 650, 0, 710, 0, 1000, h 0, v -1000',
            gradient: 'l(0, 0.5, 1, 0.5)rgba(0,0,0,.5)-rgba(170,170,170,.15)',
            endingPath: 'M 0, 0, h 150, C 150, 290, 150, 350, 150, 500 S 150, 710, 150, 1000, h -150, v -1000',
            calculateGradient: function(x) {
                var factor = (0.8 - 0.6*x/window.innerWidth);
                var leftEdgeOpacity = factor;
                var rightEdgeOpacity = 0.3*factor;
                return 'l(0, 0.5, 1, 0.5)rgba(0,0,0,' + leftEdgeOpacity + ')-rgba(0,0,0,' + rightEdgeOpacity + ')';
            },
            endingCondition: function(x) {
                return x <= MAX_ZONE_SIZE;
            },
            calculateZoneSize: function(x) {
                var windowWidth = window.innerWidth;
                return Math.floor( MAX_ZONE_SIZE*(1/3*MAX_ZONE_SIZE + 2/3*x - 1/2*windowWidth) /
                (MAX_ZONE_SIZE - 1/2*windowWidth) );
            }
        });
    }

    function createRightZone() {
        return new DragZone({
            zoneSelector: '.drag-zone:last-child',
            svgSelector: '.drag-zone:last-child > .drag-slider',
            path: 'M 150, 0, h 0, C 150, 290, 0, 350, 0, 500 C 0, 650, 150, 710, 150, 1000, h 0, v -1000',
            gradient: 'l(0, 0.5, 1, 0.5)rgba(170,170,170,.15)-rgba(0,0,0,.5)',
            endingPath: 'M 150, 0, h -150, C 0, 290, 0, 350, 0, 500 S 0, 710, 0, 1000, h 150, v -1000',
            calculateGradient: function(x) {
                var factor = (0.2 + 0.6*x/window.innerWidth);
                var leftEdgeOpacity = 0.3*factor;
                var rightEdgeOpacity = factor;
                return 'l(0, 0.5, 1, 0.5)rgba(0,0,0,' + leftEdgeOpacity + ')-rgba(0,0,0,' + rightEdgeOpacity + ')';
            },
            endingCondition: function(x) {
                return window.innerWidth - x <= MAX_ZONE_SIZE;
            },
            calculateZoneSize: function(x) {
                var windowWidth = window.innerWidth;
                return Math.floor( MAX_ZONE_SIZE*(1/6*windowWidth + 1/3*MAX_ZONE_SIZE - 2/3*x) /
                (MAX_ZONE_SIZE - 1/2*windowWidth) );
            }
        });
    }

    return {
        create: function (type) {
            var zone;

            switch (type) {
                case 'left':
                    zone = createLeftZone();
                    break;
                case 'right':
                    zone = createRightZone();
                    break;
                default:
                    zone = createLeftZone();
            }

            return zone;
        }
    };
}];
},{}],
"158":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["GuideType", "BaseGuide", "HintGuide", "OnboardingGuide", function(GuideType, BaseGuide, HintGuide, OnboardingGuide) {
    return {
        create: function (source) {
            var guide;

            switch (source.type) {
                case GuideType.HINT:
                    guide = new HintGuide(source);
                    break;
                case GuideType.ONBOARDING:
                    guide = new OnboardingGuide(source);
                    break;
                default:
                    guide = new BaseGuide(source);
            }

            return guide;
        }
    };
}];
},{}],
"159":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["GuideRuleType", "CountRule", "TimeRule", function(GuideRuleType, CountRule, TimeRule) {
    return {
        create: function (source) {
            var rule;

            switch (source.type) {
                case GuideRuleType.COUNT:
                    rule = new CountRule(source);
                    break;
                case GuideRuleType.TIME:
                    rule = new TimeRule(source);
                    break;
                default:
                    rule = new CountRule(source);
            }

            return rule;
        }
    };
}];
},{}],
"160":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["guideFactory", function(guideFactory) {
    return {
        deserialize: function(hints) {
            return hints.map(function(hintJson) {
                return guideFactory.create(hintJson);
            });
        },
        serialize: function(hints) {
            return hints.map(function(hintInstance) {
                return hintInstance.json();
            });
        }
    };
}];
},{}],
"161":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["messagingService", "hintSerializer", function(messagingService, hintSerializer) {
    let hints = [];
    let activeHint;

    return {
        get hints() {
            return hints;
        },

        get hintDisplayed() {
            return activeHint && activeHint.visible;
        },

        handleAction(hint, eventType) {
            switch (eventType) {
                case 'show':
                    if (!(this.hintDisplayed)) {
                        const actionExecuted = hint.show();

                        if (actionExecuted) {
                            activeHint = hint;
                        }
                    }
                    break;
                case 'disable':
                    hint.disable();
                    break;
                case 'enable':
                    hint.enable();
                    break;
            }

            this.sync();
        },

        load() {
            return messagingService.send({type: 'get_hints'}).then(response => {
                hints = hintSerializer.deserialize(response.hints || []);
                return hints;
            });
        },

        sync() {
            return messagingService.send({type: 'save_hints', hints: hintSerializer.serialize(hints)});
        }
    };
}];
},{}],
"162":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["guideFactory", "GuideType", function(guideFactory, GuideType) {
    var guides = [ //TODO - refactor onboarding source
        {
            type: GuideType.ONBOARDING,
            selector: 'footer menu',
            positioningMode: 'left',
            shift: {
                left: {
                    value: -30,
                    unit: '%'
                },
                top: {
                    value: -70,
                    unit: '%'
                }
            },
            className: 'menu-guide',
            description: 'Смотрите!',
            helpTitle: 'Меню быстрого доступа',
            helpText: 'Теперь в Закладки, Историю и Загрузки можно перейти в один клик.',
            imgUrl: '/img/onboarding/menu.png'
        },
        {
            type: GuideType.ONBOARDING,
            selector: '.search',
            positioningMode: 'right',
            shift: {
                left: {
                    value: -150,
                    unit: '%'
                },
                top: {
                    value: -35,
                    unit: '%'
                }
            },
            className: 'search-guide',
            description: 'Ищите в интернете!',
            helpTitle: 'Быстрый и удобный поиск',
            helpText: 'Находите картинки, видео, рецепты — весь интернет готов помочь.',
            imgUrl: '/img/onboarding/search.png'
        },
        {
            type: GuideType.ONBOARDING,
            selector: '.grid',
            positioningMode: 'right-bottom',
            shift: {
                left: {
                    value: 40,
                    unit: '%'
                },
                top: {
                    value: -50,
                    unit: '%'
                }
            },
            className: 'adding-guide',
            description: 'Добавляйте<br>любимые<br>сайты!',
            helpTitle: 'Любимые сайты под рукой',
            helpText: 'Соберите свой набор сайтов и перемещайтесь в интернете быстрее.',
            imgUrl: '/img/onboarding/adding.png'
        }
    ];

    return {
        createGuides: function () {
            return guides.map(function(guideSource) {
                return guideFactory.create(guideSource);
            });
        }
    };
}];
},{}],
"163":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$http", "$q", "onboardingGuidesCreator", "urlParamsService", "messagingService", "overlayService", "extensionInfo", function($window, $http, $q, onboardingGuidesCreator, urlParamsService, messagingService,
                                        overlayService, extensionInfo) {
    let visible = false;
    const predefinedSlides = [
        {
            type: 'themes',
            title: 'Выберите фон',
            description: 'Яркий фон из нашей коллекции поднимет вам настроение.',
            actionText: 'Продолжить'
        },
        {
            type: 'tiles',
            title: 'Добавьте любимые сайты',
            description: 'Разместите сайты на Пульте, чтобы они всегда были под рукой.',
            actionText: 'Добавить'
        }
    ];

    function loadSlides() {
        // Slides used to come from the Mail.ru ad server; now they are built in.
        return $q.when(predefinedSlides.map(slide => Object.assign({}, slide)));
    }


    return {
        get visible() {
            return visible;
        },
        getSlides() {
            return loadSlides();
        },
        checkIfShouldOpen: function() {
            return messagingService.send({type: 'check_onboarding_is_required'}).then(function(isRequired) {
                if (isRequired || urlParamsService.getParam('onboarding') === 'true') {

                    visible = true;
                    overlayService.show('onboarding');
                } else {
                    visible = false;
                }
                return visible;
            });
        },
        close: function() {
            visible = false;
            overlayService.hide('onboarding');
        }
    };
}];
},{}],
"164":[function(require,module,exports){
"use strict";

// Analytics removed: metrics are dropped locally and never leave the browser.
module.exports = /*@ngInject*/ ["$q", function($q) {
    return {
        send: function() {
            return $q.when(null);
        }
    };
}];
},{}],
"165":[function(require,module,exports){
"use strict";

var presetsDialogOpeners = require('./../../../common/constants/presets-dialog-openers');

module.exports = /*@ngInject*/ ["$q", "tabService", "boardsService", "tileFactory", "presetsDialogService", "highlightService", function($q, tabService, boardsService, tileFactory, presetsDialogService, highlightService) {
    function openNotificationUrl(notification) {
        return $q.when(tabService.update({ url: notification.data.url }));
    }

    function addTile(notification) {
        const tile = tileFactory.create(notification.data.tile);

        const tileInfo = boardsService.findTileInfo(tile);

        if (tileInfo) {
            highlightService.highlightTile(tileInfo);
            return $q.when(false);
        }

        if (boardsService.boardsList.hasNoPlaceToAdd) {
            return $q.when(false);
        }

        const isAdded = boardsService.addTile(tile);

        if (isAdded) {
            boardsService.sync();
        }

        return $q.when(isAdded);
    }

    function offerPreset(notification) {
        return presetsDialogService.open(notification.data.presetId, presetsDialogOpeners.NOTIFICATIONS);
    }

    return {
        handleAction: function(notification) {
            switch (notification.type) {
                case 'open':
                    return openNotificationUrl(notification);
                case 'add':
                    return addTile(notification);
                case 'add_preset':
                    return offerPreset(notification);
            }

            return $q.when(true);
        }
    };
}];
},{"./../../../common/constants/presets-dialog-openers":226}],
"166":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$http", "$timeout", "$window", "extensionInfo", "messagingService", "metricService", "objectUtils", "arrayUtils", function($q, $http, $timeout, $window, extensionInfo, messagingService,
                                        metricService, objectUtils, arrayUtils) {

    const NOTIFICATIONS_IN_CHUNK = 10;
    const NOTIFICATIONS_COUNT_UPDATE_DELAY = 250;

    let notifications = [ ];
    let tempNotifications = [ ]; //array for keeping updated notifications when notification center is opened
    let newNotificationsCount = 0;
    let isOpened = false;

    function setNewNotificationsCount() {
        $timeout(() => {
            newNotificationsCount = notifications.filter(notification => !notification.viewed).length;
        }, NOTIFICATIONS_COUNT_UPDATE_DELAY);
    }

    function loadNewNotifications() {
        return $q.when([ ]); // remote notifications (ad server) removed
    }


    function updateNotifications(oldNotifications, notificationsFromServer) {
        return oldNotifications.map(oldNotification=> {
            const sameNotificationWithNewData = notificationsFromServer.find(newNotification => oldNotification.bannerId === newNotification.bannerId);
            return Object.assign({}, oldNotification, sameNotificationWithNewData);
        });
    }

    function findNewNotifications(notificationsFromServer, oldNotifications) {
        return notificationsFromServer.filter(newNotification => {
            return !oldNotifications.some(oldNotification => oldNotification.bannerId === newNotification.bannerId);
        });
    }

    function sortNotificationsByBannerId(notifs) {
        return notifs.sort((a, b) => b.bannerId - a.bannerId);
    }

    function sync(temp) {
        return messagingService.send({ type: 'save_notifications', notifications: temp ? tempNotifications : notifications });
    }

    function load() {
        return $q.all([
            messagingService.send({ type: 'get_notifications'}),
            loadNewNotifications()
        ]).then(data => {
            const oldNotifications = Array.isArray(data[0]) ? data[0] : [ ];
            const notificationsFromServer = Array.isArray(data[1]) ? data[1] : [ ];

            const updatedNotifications = updateNotifications(oldNotifications, notificationsFromServer);
            const newestNotifications = findNewNotifications(notificationsFromServer, oldNotifications);

            const sortedNotifications = sortNotificationsByBannerId(newestNotifications.concat(updatedNotifications));
            notifications = arrayUtils.uniq(sortedNotifications, n => n.bannerId);
            setNewNotificationsCount();
        });
    }

    load().then(sync);

    return {
        get notificationsCount() {
            return notifications.length;
        },

        get newNotificationsCount() {
            return newNotificationsCount;
        },

        get isOpened() {
            return isOpened;
        },

        toggle() {
            if (isOpened) {
                this.close();
            } else {
                this.open();
            }
        },

        open() {
            metricService.send('notifications_opened', [this.newNotificationsCount]);
            isOpened = true;
            tempNotifications = notifications.map(notification => Object.assign({}, notification, {viewed: true}));
            this.sync(true);
        },

        close() {
            isOpened = false;
            notifications = tempNotifications;
            setNewNotificationsCount();
        },

        getNotifications(chunks) {
            return notifications.slice(0, chunks * NOTIFICATIONS_IN_CHUNK);
        },

        load,

        sync
    };
}];
},{}],
"167":[function(require,module,exports){
"use strict";

const presetsDialogOpeners = require('./../../../common/constants/presets-dialog-openers');

module.exports = /*@ngInject*/ ["$rootScope", "presetsService", "boardsService", "urlParamsService", "messagingService", "ngDialog", "metricService", function($rootScope, presetsService, boardsService, urlParamsService, messagingService, ngDialog, metricService) {
    const PRESET_ID = 'presetid';

    function open(presetId, openedBy) {
        return presetsService.getPresetInfo(presetId).then(presetInfo => {
            if (presetInfo) {
                const scope = $rootScope.$new();
                scope.presetInfo = presetInfo;

                let presetsDialog = ngDialog.open({
                    template: `<presets-dialog></presets-dialog>`,
                    plain: true,
                    className: 'presets-dialog',
                    appendTo: 'body',
                    scope
                });

                metricService.send('preset_dialog_show', [presetId, openedBy]);

                presetsDialog.closePromise.then(data => {
                    let ok = 0;

                    if (data.value === 'ok') {
                        ok = 1;
                        presetsService.addPreset(presetId);
                        ngDialog.closeAll();
                    }

                    metricService.send('preset_dialog_close', [presetId, ok, openedBy]);

                    scope.$destroy();
                    urlParamsService.removeParam(PRESET_ID);
                });
            }
        });
    }

    function checkIfpageWithPresetDialog() {
        const presetId = urlParamsService.getParam(PRESET_ID);

        if (presetId) {
            open(presetId, presetsDialogOpeners.URL);
        }
    }

    return {
        open,
        init: checkIfpageWithPresetDialog
    };
}];
},{"./../../../common/constants/presets-dialog-openers":226}],
"168":[function(require,module,exports){
"use strict";

// "Collections" (presets) were delivered from Mail.ru servers. The feature is disabled:
// the service always reports an empty list, so the UI for it stays hidden.
module.exports = /*@ngInject*/ ["$q", function($q) {
    return {
        get presets() { return [ ]; },
        get allPresets() { return [ ]; },
        get categories() { return [ ]; },
        haveUpdates() { return false; },
        load() { return $q.when(); },
        getPresetsByCategory() { return [ ]; },
        addPreset() { return $q.when(); },
        getPresetInfo() { return $q.when(null); },
        markPresetsVisited() { return $q.when(); }
    };
}];
}
,{}],
"169":[function(require,module,exports){
"use strict";

var PromoActionType = require('../../../common/models/promo-action-type');
var presetsDialogOpeners = require('./../../../common/constants/presets-dialog-openers');

module.exports = /*@ngInject*/ ["$q", "$window", "boardsService", "tileFactory", "presetsDialogService", function($q, $window, boardsService, tileFactory, presetsDialogService) {
    function createTileFromAction(action) {
        var promoSite = action.data.site;
        var targetSite = Object.assign({}, promoSite);
        if (promoSite.fixedUrl) {
            targetSite.url = promoSite.fixedUrl;
        }
        return tileFactory.create(targetSite);
    }

    function add(action) {
        if (boardsService.boardsList.hasNoPlaceToAdd) {
            return $q.when(false);
        }

        const isAdded = boardsService.addTile(createTileFromAction(action));

        if (isAdded) {
            boardsService.sync();
        }

        return $q.when(isAdded);
    }

    function addAndOpen(action) {
        if (!boardsService.boardsList.hasNoPlaceToAdd) {
            boardsService.addTileSilently(createTileFromAction(action));
        }

        return open(action);
    }

    function open(action) {
        var promoUrl = action.data.site.url;
        return openPromoUrl(promoUrl);
    }

    function openPromoUrl(url) {
        return $q.when($window.open(url, '_self'));
    }

    function openPresetDialog(action) {
        presetsDialogService.open(action.data.presetId, presetsDialogOpeners.PROMO);

        return $q.when({
            hideThen: true
        });
    }

    return {
        handleAction: function(action) {
            switch (action.actionType) {
                case PromoActionType.OPEN:
                    return open(action);
                case PromoActionType.ADD_TO_GRID:
                    return add(action);
                case PromoActionType.ADD_TO_GRID_AND_OPEN:
                    return addAndOpen(action);
                case PromoActionType.ADD_PRESET:
                    return openPresetDialog(action);
            }

            return $q.when(true);
        }
    };
}];
},{"../../../common/models/promo-action-type":243,"./../../../common/constants/presets-dialog-openers":226}],
"170":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$document", function($window, $document) {
    return {
        markAdded: function() {
            var block = angular.element($document[0].querySelector('div.promo'));
            var scope = block.scope();

            scope.added = true;
        }
    };
}];
},{}],
"171":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["messagingService", function(messagingService) {
    return {
        saveMetaFromPromo: function(promo) {
            var site = promo.action.data.site;
            var meta = {
                imageUrl: promo.icon.url,
                url: site.fixedUrl || site.url,
                background: promo.background.color,
                title: site.title
            };

            return messagingService.send({ type: 'save_meta_for_promo', meta: meta });
        }
    };
}];
},{}],
"172":[function(require,module,exports){
"use strict";

// Advertising ("promo" banners from ad.mail.ru) removed: there is never anything to show.
module.exports = /*@ngInject*/ ["$q", function($q) {
    return {
        isHidden: function() { return $q.when(true); },
        markHidden: function() { return $q.when(); },
        getPromo: function() { return $q.when([ ]); }
    };
}];
}
,{}],
"173":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", function($window) {
    return {
        evaluate: function(expression) {
            var solution;

            try {
                solution = $window.Parser.evaluate(expression);
            } catch (e) {
                return null;
            }

            if (Number.isNaN(parseFloat(solution))) {
                return null;
            }

            return Number(solution);
        }
    };
}];
},{}],
"174":[function(require,module,exports){
"use strict";

// "Например, ..." search examples were served by the Mail.ru ad server - removed.
module.exports = /*@ngInject*/ ["$q", function($q) {
    return {
        getExample() {
            return $q.when(null);
        }
    };
}];
}
,{}],
"175":[function(require,module,exports){
"use strict";
var strings = require('../../../common/utils/strings');

module.exports = /*@ngInject*/ ["tileStorageFactory", "tileFactory", function(tileStorageFactory, tileFactory) {
    function isNotEmpty(query) {
        return query !== undefined && query !== null && query !== '' && query !== ' ';
    }

    function isLongerThan(query, num) {
        return query.length > num;
    }

    function filterSitesByQuery(sites, query, limit) {
        var lowercasedQuery = query.toLowerCase();
        return sites
            .filter(function(site) {
                return site.url && (site.url.toLowerCase().includes(lowercasedQuery) || site.title.toLowerCase().includes(lowercasedQuery));
            })
            .map(function(site) {
                site.similarity = Math.max(strings.score(site.url, query, 1), strings.score(site.title, query, 1));
                return site;
            })
            .sort(function(a, b) {
                return a.similarity >= b.similarity ? -1 : 1;
            })
            .slice(0, limit);
    }

    var favorites = tileStorageFactory.create('favorites');

    return {
        getFavoritesByQuery: function(query) {
            return favorites.get().then(function(sites) {
                if (!isNotEmpty(query) || !isLongerThan(query, 2)) {
                    return [];
                }

                return filterSitesByQuery(sites, query, 4);
            });
        }
    };
}];

},{"../../../common/utils/strings":270}],
"176":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$http", "$q", "suggestsFactory", "suggestsService", "mathService", function($http, $q, suggestsFactory, suggestsService, mathService) {
    function createSuggestFromQuery(query) {
        if (firstSuggest === null) {
            firstSuggest = suggestsFactory.create({text: query || '', isQuery: true, selected: true});
        } else {
            firstSuggest.text = query || '';
            firstSuggest.selected = true;
        }
        return [firstSuggest];
    }

    function createMathEvaluationSuggest(query) {
        var solution = mathService.evaluate(query);
        var result = [];

        if (solution) {
            solution = "= " + solution.toFixed(2);
            result.push(suggestsFactory.create({text: solution, query: query}));
        }
        return result;
    }

    function createServerSuggests(query) {
        return suggestsService.request(query)
            .then(function (data) {
                var sites = data.sites.map(function(site) {
                    site.type = 'site';
                    site.query = query;
                    return suggestsFactory.create(site);
                });
                var items = data.items.map(function(item) {
                    return suggestsFactory.create({text: item.textMarked, query: query});
                });
                //add mail.ru suggests
                return sites.concat(items);
            }, function() {
                return [];
            });
    }

    var firstSuggest = null;

    return {
        getFirstSuggest(query) {
            return createSuggestFromQuery(query)[0];
        },
        initSuggestsWithQuery: function(query) {
            return createSuggestFromQuery(query);
        },
        createSuggestsForQuery: function(query) {
            var inputData = createSuggestFromQuery(query);
            var mathData = createMathEvaluationSuggest(query);

            return createServerSuggests(query)
                .then(function(suggestsData) {
                    return inputData.concat(mathData, suggestsData);
                });
        }
    };
}];

},{}],
"177":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["Suggest", "SiteSuggest", function(Suggest, SiteSuggest) {
    return {
        create: function(source) {
            var suggest;
            switch (source.type) {
                case 'site':
                    suggest = new SiteSuggest(source);
                    break;
                default:
                    suggest = new Suggest(source);
                    break;
            }
            return suggest;
        }
    };
}];
},{}],
"178":[function(require,module,exports){
"use strict";

// Search suggestions from the default search engine of the browser.
// Response is converted to the format the rest of the app used for the old suggests server:
// { items: [ { textMarked } ], sites: [ { text, desc, link, golink } ] }
module.exports = /*@ngInject*/ ["$http", "$q", "$timeout", function($http, $q, $timeout) {
    // Запрос уходит через 150 мс после последнего нажатия; незавершённый прошлый — отменяется
    var DEBOUNCE = 150;
    var pending = null;

    function convert(data) {
        var result = { items: [ ], sites: [ ] };

        if (!Array.isArray(data) || !Array.isArray(data[1])) {
            return result;
        }

        var suggestions = data[1].slice(0, 8);
        var descriptions = Array.isArray(data[2]) ? data[2] : [ ];
        var meta = data[4] || { };
        var types = meta['google:suggesttype'] || [ ];

        suggestions.forEach(function(text, index) {
            if (typeof text !== 'string' || text === '') {
                return;
            }

            if (types[index] === 'NAVIGATION' && /^https?:\/\//i.test(text)) {
                result.sites.push({
                    text: text,
                    desc: descriptions[index] || text.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
                    link: text,
                    golink: text
                });
            } else {
                result.items.push({ textMarked: text });
            }
        });

        return result;
    }

    return {
        request: function(query) {
            if (!query || !query.trim()) {
                return $q.when({ items: [ ], sites: [ ] });
            }

            if (pending) { $timeout.cancel(pending.timer); pending.cancel.resolve(); pending.deferred.reject('superseded'); }
            var deferred = $q.defer();
            var cancel = $q.defer();
            var me = pending = { deferred: deferred, cancel: cancel };
            $timeout(function() { cancel.resolve(); }, DEBOUNCE + 5000, false); // общий таймаут 5 с
            me.timer = $timeout(function() {
                send(query, cancel.promise).then(deferred.resolve, deferred.reject).finally(function() { if (pending === me) pending = null; });
            }, DEBOUNCE, false);
            return deferred.promise;
        }
    };

    function send(query, cancelPromise) {
            var url = window.AmigoSearch.suggestUrl(query);
            // Подсказки выключены в настройках браузера или их нет у поисковой системы
            if (!url) return $q.when({ items: [ ], sites: [ ] });
            return $http({
                method: 'GET',
                url: url,
                withCredentials: false,
                timeout: cancelPromise
            }).then(function(response) {
                if (response.status === 200) {
                    return convert(response.data);
                }

                return $q.reject(response);
            }, function() {
                return $q.reject();
            });
    }
}];
}
,{}],
"179":[function(require,module,exports){
"use strict";

const tilesModes = require('./../../../common/constants/tiles-modes');

module.exports = /*@ngInject*/ ["$window", "$rootScope", "$q", "objectUtils", "messagingService", function($window, $rootScope, $q, objectUtils, messagingService) {
    let settings = { };

    function isCorrectIndex(index, boardsCount) {
        return Number.isInteger(index) && index >= 0 && index < boardsCount;
    }

    return {
        get modesList() {
            return Object.values(tilesModes);
        },

        get activeBoardIndex() {
            return settings.activeBoardIndex || 0;
        },

        get currentMode() {
            return settings.mode || tilesModes.mix.name;
        },

        get maxTilesCount() {
            const mode = this.getModeByName(settings.mode);
            return mode ? mode.maxCount : 8;
        },

        setActiveBoardIndex(index, boardsCount) {
            if (index !== settings.activeBoardIndex) {
                settings.activeBoardIndex = isCorrectIndex(index, boardsCount) ? index : settings.activeBoardIndex;
                void 0;
                return this.sync();
            }

            return $q.reject();
        },

        setMode(modeName) {
            if (modeName !== settings.mode) {
                settings.mode = modeName;
                void 0;
                return this.sync();
            }

            return $q.reject();
        },

        getModeByName(modeName) {
            return tilesModes[modeName];
        },

        init(boardsData) {
            boardsData = boardsData || { };
            const boards = Array.isArray(boardsData.boards) ? boardsData.boards : [];
            settings = objectUtils.isObject(boardsData.settings) ? boardsData.settings : { };

            const activeBoardIndex = settings.activeBoardIndex;
            settings.activeBoardIndex = isCorrectIndex(activeBoardIndex, boards.length) ? activeBoardIndex : 0;

            void 0;
        },

        sync() {
            return messagingService.send({ type: 'save_boards_settings', settings });
        }
    };
}];
},{"./../../../common/constants/tiles-modes":229}],
"180":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    class SelectionManager {
        constructor() {
            this._items = new Map();
        }

        get items() {
            return Array.from(this._items.values());
        }

        get itemsCount() {
            return this._items.size;
        }

        getItem(id) {
            return this._items.get(id);
        }

        add(id, item) {
            this._items.set(id, item);
        }

        remove(id) {
            this._items.delete(id);
        }

        has(id) {
            return this._items.has(id);
        }

        clear() {
            this._items.clear();
        }
    }



    return new SelectionManager();
};
},{}],
"181":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$cacheFactory", "messagingService", "tileFactory", function($q, $cacheFactory, messagingService, tileFactory) {
    let globalId = 0;

    const mapper = (prefix) => (item) => {
        return tileFactory.create({
            id: `showcase_${prefix}_${globalId++}`,
            url: item
        });
    };

    const cache = $cacheFactory('showcase');

    return {
        getShowcases: function(showcase) {
            const cachedValue = cache.get(showcase);

            if (cachedValue) {
                return $q.when(cachedValue.rows);
            }

            return messagingService.send({ type: 'get_showcase', showcase: showcase }).then(res => {
                if (!res) {
                    return [];
                }

                const processedShowcase = {
                    rows: []
                };

                res.rows.forEach(row => {
                    processedShowcase.rows.push({
                        title: row.title,
                        tileSize: row.tileSize,
                        tiles: row.tiles.map(mapper(showcase))
                    });
                });

                cache.put(showcase, processedShowcase);

                return processedShowcase.rows;
            });
        }
    };
}];
},{}],
"182":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    var newYear = {
        fireworksEnabled: false
    };

    return {
        get fireworksEnabled() {
            return newYear.fireworksEnabled;
        },
        enableFireworks: function() {
            newYear.fireworksEnabled = true;
        },
        disableFireworks: function() {
            newYear.fireworksEnabled = false;
        }
    };
};
},{}],
"183":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    var configMap = { };

    this.configMap = function(map) {
        configMap = map;
    };

    this.$get = [ '$window', function($window) {
        return {
            getConfig: function() {
                var matchedSize;

                for (var size in configMap) {
                    if (configMap.hasOwnProperty(size) && $window.matchMedia(size).matches) {
                        matchedSize = configMap[size];
                    }
                }

                if (matchedSize === undefined) {
                    matchedSize = configMap[Object.keys(configMap)[0]];
                }

                return matchedSize;
            }
        };
    } ];
};

},{}],
"184":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$q", "$http", "$window", "themesService", "imageLoader", "fileSystem", "messagingService", function($rootScope, $q, $http, $window, themesService, imageLoader, fileSystem, messagingService) {

    let themesLoading = false;
    let canceller = null;

    return {
        isLoading() {
            return themesLoading;
        },

        stopLoading() {
            if (themesLoading && canceller) {
                canceller.resolve();
            }

            themesLoading = false;
            canceller = null;
        },

        loadActiveThemeImage() {
            if (themesLoading && canceller) {
                canceller.resolve();
            }

            themesLoading = true;
            canceller = $q.defer();

            const themeImage = themesService.activeTheme.fullImage;
            const themeName = themesService.activeTheme.name;

            return imageLoader.loadBlob(themeImage, canceller.promise).then(response => {
                return fileSystem.saveFile(response.data, themeName).then(dataUrl => {
                    messagingService.send({ type: 'add_theme_local_image', themeName, imageUrl: dataUrl });

                    themesLoading = false;
                    return dataUrl;
                });
            });
        }
    };
}];
},{}],
"185":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$q", "$http", "$window", "messagingService", "switchZoneService", "imageLoader", "$timeout", function($rootScope, $q, $http, $window, messagingService, switchZoneService, imageLoader, $timeout) {

    let themesData = setEmptyThemesData();
    let activeTheme;

    function getRandomTheme() {
        const availableThemes = themesData.themes.filter(theme => !theme.hidden);
        return availableThemes[Math.floor(Math.random() * availableThemes.length)];
    }

    function findActiveTheme() {
        return themesData.themes.find(theme => theme.id === themesData.settings.activeId);
    }

    function setEmptyThemesData() {
        return {
            themes: [ ],
            authors: [ ],
            categories: [ ],
            onboardingThemes: [ ],
            settings: { }
        };
    }

    return {
        get themes() {
            return themesData.themes.filter(theme => !theme.hidden);
        },

        get loadedThemes() {
            return this.themes.filter(theme => theme.own);
        },

        get hasThemes() {
            return themesData.themes.length > 0;
        },

        get activeTheme() {
            return activeTheme;
        },

        get activeThemeLocalImage() {
            return themesData.settings.localImages && themesData.settings.localImages[activeTheme.name];
        },

        get activeThemeName() {
            if (this.isRandom()) {
                return 'shuffle';
            }

            if (this.activeTheme === undefined) {
                return 'none';
            }

            return activeTheme.name;
        },

        set activeTheme(theme) {
            themesData.settings = Object.assign({}, themesData.settings, {
                random: false,
                activeId: theme.id
            });

            activeTheme = theme;
            this.sync();
        },

        get authors() {
            return themesData.authors.map(author => {
                const authorThemes = themesData.themes.filter(theme => author.themes.includes(theme.id));

                return {
                    id: author.id,
                    name: author.name,
                    link: author.link,
                    themes: authorThemes
                };
            });
        },

        get categories() {
            return themesData.categories || [];
        },

        get onboardingThemes() {
            return themesData.onboardingThemes || [];
        },

        getThemeByName(name) {
            return themesData.themes.find(theme => theme.name === name);
        },

        getThemesByCategory(category) {
            const categoryObj = themesData.categories.find(ctgry => category.name === ctgry.name);
            return categoryObj ? this.themes.filter(theme => categoryObj.themes.includes(theme.name)) : [];
        },

        disableThemes() {
            themesData.settings = Object.assign({}, themesData.settings, {
                random: false,
                activeId: -1
            });

            activeTheme = undefined;
            this.sync();
        },

        randomizeThemes() {
            activeTheme = getRandomTheme();

            themesData.settings = Object.assign({}, themesData.settings, {
                random: true,
                activeId: activeTheme.id
            });

            this.sync();
        },

        isRandom() {
            return themesData.settings.random;
        },

        load() {
            return messagingService.send({ type: 'get_themes' })
                .then(response => {
                    void 0;
                    themesData = response || setEmptyThemesData();
                    activeTheme = findActiveTheme();
                    $rootScope.$broadcast('theme:changed');
                })
                .catch(() => {
                    themesData = setEmptyThemesData();
                });
        },

        sync() {
            $rootScope.$broadcast('theme:changed');
            return messagingService.send({ type: 'save_themes_settings', themesData });
        }
    };
}];

},{}],
"186":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "themesService", "themeImageService", "messagingService", "metricService", "asyncForEach", "guid", function($q, themesService, themeImageService, messagingService,
                                        metricService, asyncForEach, guid) {
    const validMimeTypes = [
        'image/jpeg',
        'image/png',
        'image/gif'
    ];

    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mb

    const invalidFileMessages = {
        type: 'Данный формат файла не поддерживается. Вы можете загрузить только файлы форматов jpg, png и gif.',
        size: 'Файл слишком большой. Вы можете загрузить файлы до 10 МБ.'
    };

    function checkIsFileValid(file) {
        const result = {
            valid: true
        };

        if (!validMimeTypes.includes(file.type)) {
            result.valid = false;
            result.message = invalidFileMessages.type;
        }

        if (file.size > MAX_FILE_SIZE) {
            result.valid = false;
            result.message = invalidFileMessages.size;
        }

        return result;
    }

    function createTheme(file, notActive) {
        const validationObj = checkIsFileValid(file);

        if (!validationObj.valid) {
            return $q.reject(validationObj.message);
        }

        const id = guid();
        const name = 'custom' + id;

        return $q.all([
            themeImageService.createFullImage(file, name),
            themeImageService.createPreviewImage(file, name)
        ]).then(data => {
            const fullImage = data[0];
            const previewImage = data[1];

            // though fullImage for own themes is local, we should also add this image to localImages list
            // because it's marker for other code that this theme is already loaded
            messagingService.send({ type: 'add_theme_local_image', name, imageUrl: fullImage });

            const theme = {
                id,
                name,
                fullImage,
                previewImage,
                colorScheme: 'light',
                hidden: false,
                own: true // flag for user's own themes
            };

            messagingService.send({ type: 'add_theme', theme, notActive });
            metricService.send('own_theme_upload', [theme.name]);
            return theme;
        });
    }

    return {
        addThemes(files) {
            return $q(resolve => {
                const themes = [];
                const error = {
                    isError: false,
                    message: ''
                };
                let notActive = false;

                asyncForEach(files, (file, index, next) => {
                    createTheme(file, notActive).then(theme => {
                        themes.push(theme);
                        notActive = true;
                        next();
                    }, errorMessage => {
                        error.isError = true;

                        if (errorMessage) {
                            error.message = errorMessage;
                        }

                        next();
                    });
                }, () => {
                    themes.forEach(theme => {
                        //messagingService.send({ type: 'add_theme', theme });
                    });

                    resolve({ error });
                });
            });
        }
    };
}];
},{}],
"187":[function(require,module,exports){
"use strict";

// Exchange rates from free, key-less sources:
//   base UAH  - National Bank of Ukraine   https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json
//   base RUB  - Central Bank of Russia      https://www.cbr-xml-daily.ru/daily_json.js
//   any other - fawazahmed0/currency-api   https://github.com/fawazahmed0/exchange-api (jsDelivr / Cloudflare Pages)
// If the official source lacks one of the chosen currencies, the generic one is used.
module.exports = /*@ngInject*/ ["$http", "$q", "customTileDataService", "widgetSettingsService", function($http, $q, customTileDataService, widgetSettingsService) {
    const CACHE_TTL = 15 * 60 * 1000;
    const RETRY_AFTER_ERROR = 5 * 60 * 1000;
    let memo = null;
    let failed = null; // { key, ts } - don't hammer the network while offline

    const pad = n => (n < 10 ? '0' : '') + n;
    const isoDate = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    const prevDay = iso => {
        const d = new Date(iso + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - 1);
        return isoDate(d);
    };

    // tries the urls one by one, returns the first parsed JSON
    const getJson = urls => urls.reduce((promise, url) => promise.catch(() => {
        return $http.get(url, { timeout: 15000 }).then(response => {
            const data = response.data;
            return typeof data === 'string' ? JSON.parse(data) : data;
        });
    }), $q.reject());

    // All sources return { date, rates, prevRates }: price of 1 unit of CODE in the base currency.

    function nbuDay(date) {
        const url = 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json' + (date ? '&date=' + date.replace(/-/g, '') : '');
        return getJson([ url ]).then(list => {
            if (!Array.isArray(list) || list.length === 0) {
                throw new Error('bad NBU response');
            }
            const rates = { UAH: 1 };
            list.forEach(item => {
                if (item.cc && item.rate > 0) {
                    rates[item.cc] = item.rate;
                }
            });
            const parts = String(list[0].exchangedate || '').split('.'); // dd.mm.yyyy
            return { date: parts.length === 3 ? parts[2] + '-' + parts[1] + '-' + parts[0] : isoDate(new Date()), rates };
        });
    }

    function nbu() {
        return nbuDay().then(today => {
            return nbuDay(prevDay(today.date))
                .then(prev => Object.assign(today, { prevRates: prev.rates }), () => today);
        });
    }

    function cbr() {
        return getJson([ 'https://www.cbr-xml-daily.ru/daily_json.js' ]).then(data => {
            if (!data || !data.Valute) {
                throw new Error('bad CBR response');
            }
            const rates = { RUB: 1 };
            const prevRates = { RUB: 1 };
            Object.keys(data.Valute).forEach(code => {
                const v = data.Valute[code];
                const nominal = v.Nominal || 1;
                rates[code] = v.Value / nominal;
                prevRates[code] = v.Previous / nominal;
            });
            return { date: String(data.Date || '').slice(0, 10), rates, prevRates };
        });
    }

    function genericDay(base, date) {
        const b = base.toLowerCase();
        return getJson([
            `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/${b}.json`,
            `https://${date}.currency-api.pages.dev/v1/currencies/${b}.json`
        ]).then(data => {
            const table = data && data[b];
            if (!table) {
                throw new Error('bad currency-api response');
            }
            const rates = { };
            Object.keys(table).forEach(code => {
                if (table[code] > 0) {
                    rates[code.toUpperCase()] = 1 / table[code];
                }
            });
            rates[base] = 1;
            return { date: data.date, rates };
        });
    }

    function generic(base) {
        return genericDay(base, 'latest').then(today => {
            if (!today.date) {
                return today;
            }
            return genericDay(base, prevDay(today.date))
                .then(prev => Object.assign(today, { prevRates: prev.rates }), () => today);
        });
    }

    function fetchRates(base, symbols) {
        const official = base === 'UAH' ? nbu : (base === 'RUB' ? cbr : null);
        const hasAll = data => symbols.every(code => data.rates[code] > 0);

        const first = official ? official().then(data => {
            if (!hasAll(data)) {
                throw new Error('missing currency in the official source');
            }
            return data;
        }) : $q.reject();

        return first.catch(() => generic(base)).then(data => {
            if (!hasAll(data)) {
                throw new Error('unknown currency');
            }
            return data;
        });
    }

    function format(base, symbols, data) {
        return {
            base,
            items: symbols.map(code => {
                const rate = data.rates[code];
                const prev = data.prevRates && data.prevRates[code];
                const changed = prev > 0 && Math.abs(rate - prev) / prev > 1e-6;
                return {
                    code,
                    rate,
                    trend: changed,
                    badTrend: changed && rate < prev,
                    title: `1 ${code} = ${rate.toFixed(4)} ${base}` + (data.date ? ` (${data.date})` : '')
                };
            })
        };
    }

    return {
        request: function () {
            return widgetSettingsService.get().then(settings => {
                const base = settings.currency.base;
                const symbols = settings.currency.symbols;
                const key = base + ':' + symbols.join(',');

                const saved = () => customTileDataService.getData('currency').then(data => {
                    return data && data.key === key ? data.result : undefined;
                });

                if (memo && memo.key === key && Date.now() - memo.ts < CACHE_TTL) {
                    return memo.result;
                }
                if (failed && failed.key === key && Date.now() - failed.ts < RETRY_AFTER_ERROR) {
                    return saved();
                }

                return fetchRates(base, symbols).then(data => {
                    failed = null;
                    const result = format(base, symbols, data);
                    memo = { key, ts: Date.now(), result };
                    customTileDataService.updateData('currency', { key, result });
                    return result;
                }).catch(() => {
                    // offline: last saved rates for the same currencies
                    failed = { key, ts: Date.now() };
                    return saved();
                });
            });
        }
    };
}];
}
,{}],
"188":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$http", "messagingService", "objectUtils", function($http, messagingService, objectUtils) {

    const version = 2; //in version 2 changed format of data and update algorithm, so old data sholud be removed from storage

    const getData = name => {
        return messagingService.send({ type: 'get_custom_tile_data', name }).then(data => {
            const tileData = data[name];
            return (tileData && tileData.version === version) ? tileData : undefined;
        }).catch(() => {
            return undefined;
        });
    };

    const updateData = (name, data) => {
        return messagingService.send({ type: 'update_custom_tile_data', name, data });
    };

    return {
        request(name, url, params, transformFn, noSave) {
            const config = {
                method: 'GET',
                url: url,
                params: params || {}
            };

            return Promise.reject(new Error("remote widget data disabled")).then(response => {
                    if (response.status === 200 && objectUtils.isObject(response.data)) {
                        const transformedData = typeof transformFn === 'function' ? transformFn(response.data) : response.data;

                        if (!transformedData) {
                            return getData(name);
                        }

                        transformedData.version = version;

                        return noSave ?
                            transformedData :
                            updateData(name, transformedData).then(() => getData(name));
                    } else {
                        return getData(name);
                    }
                }, () => {
                    return getData(name);
                });
        },
        getData(name) {
            return getData(name);
        },
        updateData(name, data) {
            data.version = version;
            return updateData(name, data);
        }
    };
}];
},{}],
"189":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "imageLoader", function($q, imageLoader) {
    function determineMailCountClass(mailCount) {
        if (mailCount > 99) {
            return 'three-letters';
        } else if (mailCount > 9) {
            return 'two-letters';
        }
        return '';
    }

    // фото ящика; если его нет или нет связи — значок «@»
    function createAvatar(src) {
        return new Promise(function(resolve) {
            if (!src) { return resolve('/img/extensions/at-sign.png'); }
            var img = new Image();
            img.onload = function() { resolve(src); };
            img.onerror = function() { resolve('/img/extensions/at-sign.png'); };
            img.src = src;
        });
    }

    return {
        formatEmailData: function (emailData) {
            return $q(function (resolve, reject) {
                var resultData = {
                    emailData: { }
                };

                if (emailData.email) {
                    $q.when(createAvatar(emailData.avatar))
                        .then(function (avatar) {
                            resultData.emailData = {
                                email: emailData.email,
                                avatar: avatar,
                                mailCount: emailData.mail_cnt,
                                mailCountClass: determineMailCountClass(emailData.mail_cnt)
                            };
                            resolve(resultData);
                        },function() {
                            reject(resultData);
                        });
                } else {
                    reject(resultData);
                }
            });
        }
    };
}];
},{}],
"190":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$http", "$rootScope", "$window", "$interval", "emailDataService", "metricService", function($http, $rootScope, $window, $interval, emailDataService, metricService) {

    function request() {
        var config = {
            method: 'GET',
            url: ''
        };
        return Promise.reject(new Error("mail counters disabled")).
            then(function (response) {
                if (response.status === 200) {
                    return response.data.data;
                } else {
                    var emptyData = {};
                    return emptyData;
                }
            });
    }

    var emailDataRefresh = 60000;
    var emailDataInterval;

    return {
        isApp: false,
        setDataListener: function (processDataCallback, noDataCallback) {
            function emailDataChain() {
                request()
                    .then(emailDataService.formatEmailData)
                    .then(processDataCallback)
                    .catch(noDataCallback);
            }

            emailDataChain();

            emailDataService.formatEmailData({}).catch(noDataCallback); //default state

            emailDataInterval = $interval(function() {
                emailDataChain();
            }, emailDataRefresh);
        },

        removeDataListener: function() {
            $interval.cancel(emailDataInterval);
        },

        openMailBox: function(isMiddle) {
            var mailUrl = 'https://e.mail.ru';

            metricService.send('tile_clicked', [ mailUrl ]).finally(function() {
                var targetWindow = isMiddle ? '_blank' : '_self';
                $window.open(mailUrl, targetWindow);
            });
        }
    };
}];
},{}],
"191":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["emailService", "mailCheckerService", "messagingService", function(emailService, mailCheckerService, messagingService) {

    return {
        create: function() {
            return messagingService.send({ type: 'check_has_mail_checker' }).then(function(isApp) {
                return isApp ? mailCheckerService : emailService;
            });
        }
    };
}];


},{}],
"192":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$chrome", "tabService", function($q, $chrome, tabService) {
    return {
        launchApp: function(id) {
            return $q(function(resolve) {
                $chrome.management.launchApp(id, function() {
                    resolve(true);
                });
            });
        },
        launchTabExtension: function(url) {
            return tabService.create({ url: url });
        }
    };
}];
},{}],
"193":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$cacheFactory", "messagingService", function($q, $cacheFactory, messagingService) {
    const KEY = 'games_widget_images';
    const cache = $cacheFactory('games_widget');

    const TILES_ON_SHOWCASE_COUNT = 6;

    const fallbackImagesRoot = '../img/showcase-placeholders/games/';
    const fallbackImages = [
        fallbackImagesRoot + '1.jpg',
        fallbackImagesRoot + '2.jpg',
        fallbackImagesRoot + '3.jpg',
        fallbackImagesRoot + '4.jpg',
        fallbackImagesRoot + '5.jpg',
        fallbackImagesRoot + '6.jpg'
    ];

    function createPreview(images) {
        images =
            images.length >= TILES_ON_SHOWCASE_COUNT ?
            images :
            images.concat(new Array(TILES_ON_SHOWCASE_COUNT));

        return {
            images: images.slice(0, TILES_ON_SHOWCASE_COUNT),
            fallbackImages: fallbackImages.slice(0, TILES_ON_SHOWCASE_COUNT)
        };
    }

    return {
        template: '<games-showcase></games-showcase>',
        className: 'add-tile games-showcase',
        getImagesForPreview: function() {
            const cachedValue = cache.get(KEY);

            if (cachedValue) {
                return $q.when(createPreview(cachedValue.images));
            }

            return messagingService.send({ type: 'get_games_widget' }).then(res => {
                if (!res) {
                    return createPreview([]);
                }

                cache.put(KEY, res);

                return createPreview(res.images);
            });
        }
    };
}];
},{}],
"194":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$http", "$interval", "customTileDataService", "objectUtils", function($q, $http, $interval, customTileDataService, objectUtils) {

    const zodiacs = [
        {
            id: 1,
            name: 'овен',
            image: '/img/horo/aries.png',
            imageDark: '/img/horo/aries-dark.png'
        },
        {
            id: 2,
            name: 'телец',
            image: '/img/horo/taurus.png',
            imageDark: '/img/horo/taurus-dark.png'
        },
        {
            id: 3,
            name: 'близнецы',
            image: '/img/horo/gemini.png',
            imageDark: '/img/horo/gemini-dark.png'
        },
        {
            id: 4,
            name: 'рак',
            image: '/img/horo/cancer.png',
            imageDark: '/img/horo/cancer-dark.png'
        },
        {
            id: 5,
            name: 'лев',
            image: '/img/horo/leo.png',
            imageDark: '/img/horo/leo-dark.png'
        },
        {
            id: 6,
            name: 'дева',
            image: '/img/horo/virgo.png',
            imageDark: '/img/horo/virgo-dark.png'
        },
        {
            id: 7,
            name: 'весы',
            image: '/img/horo/libra.png',
            imageDark: '/img/horo/libra-dark.png'
        },
        {
            id: 8,
            name: 'скорпион',
            image: '/img/horo/scorpio.png',
            imageDark: '/img/horo/scorpio-dark.png'
        },
        {
            id: 9,
            name: 'стрелец',
            image: '/img/horo/sagittarius.png',
            imageDark: '/img/horo/sagittarius-dark.png'
        },
        {
            id: 10,
            name: 'козерог',
            image: '/img/horo/capricorn.png',
            imageDark: '/img/horo/capricorn-dark.png'
        },
        {
            id: 11,
            name: 'водолей',
            image: '/img/horo/aquarius.png',
            imageDark: '/img/horo/aquarius-dark.png'
        },
        {
            id: 12,
            name: 'рыбы',
            image: '/img/horo/pisces.png',
            imageDark: '/img/horo/pisces-dark.png'
        }
    ];

    const API_URL = '';
    const horoType = 'horo';
    const horoRefresh = 600000;
    const horoDataCallbacks = {
        process: null,
        nodata: null
    };

    let horoData;
    let horoInterval;

    function getRandomSign() {
        return Math.floor(Math.random() * 12 + 1);
    }

    function getSign() {
        return customTileDataService.getData(horoType).then(data => {
            return (data && data.id && data.manually) ? data.id : NaN;
        });
    }

    function formatHoroData(dataObj) {
        const data = objectUtils.getPropertyByPath(dataObj, 'data');

        if (!objectUtils.isObject(data)) {
            return undefined;
        }

        const currentZodiacName = data.zodiac.toLowerCase();
        const zodiacData = zodiacs.find(zodiac => zodiac.name === currentZodiacName);

        return {
            id: zodiacData.id,
            url: data.url,
            prediction: /^<p>(.*)<\/p>/.exec(data.description)[1].substr(0, 100).toLowerCase()
        };
    }

    function makeRequest(params, noSave) {
        return customTileDataService.request(horoType, API_URL, params, formatHoroData, noSave);
    }

    function getPrediction(id) {
        if (!isNaN(id)) {
            return makeRequest({ _SITEZONE: id });
        }

        return makeRequest({ }).then(data => {
            return data !== undefined ? data : makeRequest({ _SITEZONE: getRandomSign() }, true);
        }, () => {
            return makeRequest({ _SITEZONE: getRandomSign() }, true);
        });
    }

    function horoDataChain() {
        getSign()
            .then(getPrediction)
            .then(data => {
                if (data && data.id) {
                    horoData = data;
                    return data;
                } else {
                    return $q.reject();
                }
            })
            .then(horoDataCallbacks.process)
            .catch(horoDataCallbacks.nodata);
    }

    return {
        get data() {
            return horoData;
        },

        get zodiacs() {
            return zodiacs;
        },

        getZodiacById(id) {
            return zodiacs.find(zodiac => zodiac.id === id);
        },

        setDataListener(processDataCallback, noDataCallback) {
            horoDataCallbacks.process = processDataCallback;
            horoDataCallbacks.nodata = noDataCallback;

            horoDataChain();

            horoInterval = $interval(() => {
                horoDataChain();
            }, horoRefresh);
        },

        removeDataListener() {
            horoDataCallbacks.process = null;
            horoDataCallbacks.nodata = null;

            $interval.cancel(horoInterval);
        },

        updateDataManually(data) {
            return customTileDataService.updateData(horoType, data).then(() => horoDataChain());
        }
    };
}];
},{}],
"195":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$window", "messagingService", "emailDataService", "metricService", function($rootScope, $window, messagingService, emailDataService, metricService) {
    var dataListenerOff;

    return {
        isApp: true,
        request: function () {
            messagingService.send({ type: 'checker_get_info' });
        },
        setDataListener: function (processDataCallback, noDataCallback) {
            this.request();

            dataListenerOff = $rootScope.$on('email:info', function(event, data) {
                emailDataService.formatEmailData(data)
                    .then(processDataCallback)
                    .catch(noDataCallback);
            });

            emailDataService.formatEmailData({}).catch(noDataCallback); //default state
        },
        removeDataListener: function() {
            dataListenerOff();
        },
        //openMailBox: function() {
        //    messagingService.send(mailCheckerAppId, {type: 'checker_start_app', key: tabId}).then(function(data) {
        //        if (data.status) {
        //            metricService.send('tile_clicked', [ 'checker_app' ]);
        //        } else {
        //            metricService.send('tile_clicked', [ 'https://e.mail.ru' ]).finally(this.openMailInTab);
        //        }
        //    }.bind(this));
        //},
        openMailInTab: function() {
            $window.open('https://e.mail.ru', '_self');
        },
        openSettings: function() {
            messagingService.send({ type: 'checker_open_settings' });
        },
        attachMailChecker: function() {
            messagingService.send({ type: 'checker_attach' });
        },
        detachMailChecker: function() {
            messagingService.send({ type: 'checker_detach' });
        }
    };
}];

},{}],
"196":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["customTileDataService", function(customTileDataService) {

    const RECOMMENDATIONS_MAX_COUNT = 3;

    function isNotEmptyString(str) {
        return str && str.length > 0;
    }

    function transformMediaData(data) {
        if (data && Array.isArray(data.list)) {
            const mediaItems = data.list.map(item => ({
                url: decodeURIComponent(item.content.url),
                title: decodeURIComponent(isNotEmptyString(item.content.title) ? item.content.title : item.content.description),
                image: item.content.preview.url
            })).slice(0, RECOMMENDATIONS_MAX_COUNT);

            return {
                mediaItems
            };
        }

        return undefined;
    }

    return {
        request(type, apiUrl) {
            return customTileDataService.request(type, apiUrl, { }, transformMediaData);
        }
    };
}];
},{}],
"197":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["gamesShowcaseService", function(gamesShowcaseService) {

    const servicesObj = {
        games: gamesShowcaseService
    };

    return {
        create(type) {
            return servicesObj[type];
        }
    };
}];
},{}],
"198":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["messagingService", function(messagingService) {
    return {
        getMeta: function(hostname) {
            return messagingService.send({ type: 'get_meta', hostname: hostname });
        },
        saveMetaForPromo: function(meta) {
            return messagingService.send({ type: 'save_meta_for_promo', meta: meta });
        }
    };
}];
},{}],
"199":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$interval", "messagingService", "objectUtils", function($q, $interval, messagingService, objectUtils) {

    function getAllRecords() {
        return messagingService.send({ type: 'get_social_records' }).then(function(rcrds) {
            if (objectUtils.isObject(rcrds)) {
                records = rcrds;
            }
        });
    }

    function findRecord(info) {
        var networkRecords = records[info.network];
        var hasNetworkRecords = Array.isArray(networkRecords);

        if (hasNetworkRecords) {
            return networkRecords.find(function(record) {
                return record.screenName === info.screenName;
            });
        }
    }

    function initRequestingData() {
        if (!socialDataIntervalId) {
            socialDataIntervalId = $interval(getAllRecords, SOCIAL_DATA_INTERVAL);
        }
    }

    var SOCIAL_DATA_INTERVAL = 60000;
    var socialDataIntervalId;
    var records = {};

    getAllRecords();

    return {
        getDataForTile: function(info) {
            initRequestingData();

            var recordData = findRecord(info);

            if (recordData) {
                return $q.when(recordData);
            }

            return messagingService.send({type: 'get_data_for_social_tile', info: info});
        }
    };
}];
},{}],
"200":[function(require,module,exports){
"use strict";

var tileFactory = require('../../../common/factory/tile-factory');

module.exports = /*@ngInject*/ function() {
    return tileFactory;
};
},{"../../../common/factory/tile-factory":232}],
"201":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$http", "$q", "customTileDataService", "widgetSettingsService", function($http, $q, customTileDataService, widgetSettingsService) {

    function determineClassByWeatherStatus(weatherStatus, weatherPrefix) {
        var className = '';

        switch(weatherStatus){
            case 1:
            case 11:
            case 14:
            case 15:
            case 20:
            case 21:
            case 23:
                className = 'weather-3';
                break;
            case 4:
                className = 'weather-7';
                break;
            case 2:
            case 3:
            case 12:
            case 13:
            case 17:
            case 27:
            case 30:
            case 33:
            case 41:
            case 42:
            case 43:
                className = 'weather-11';
                break;
            case 5:
            case 16:
            case 22:
            case 24:
            case 26:
            case 28:
            case 31:
            case 32:
                className = 'weather-2';
                break;
            case 6:
            case 9:
            case 10:
            case 18:
            case 25:
            case 48:
                className = weatherPrefix === 'n' ? 'weather-2' : 'weather-5';
                break;
            case 7:
                className = 'weather-1';
                break;
            case 8:
            case 19:
            case 29:
            case 34:
            case 35:
            case 36:
            case 37:
            case 38:
            case 39:
            case 40:
            case 44:
            case 45:
            case 46:
            case 47:
                className = 'weather-4';
                break;

        }

        return className;
    }

    function determineColorByTemperature(value) {

        if (value < -30) {
            return '#1e0278';
        }
        if (value >= -30 && value < -27) {
            return '#0613a0';
        }
        if (value >= -27 && value < -24) {
            return '#071ac5';
        }
        if (value >= -24 && value < -21) {
            return '#0a21ec';
        }
        if (value >= -21 && value < -18) {
            return '#074eed';
        }
        if (value >= -18 && value < -15) {
            return '#146ef4';
        }
        if (value >= -15 && value < -12) {
            return '#0c81e4';
        }
        if (value >= -12 && value < -9) {
            return '#0f90da';
        }
        if (value >= -9 && value < -6) {
            return '#0fa8e1';
        }
        if (value >= -6 && value < -3) {
            return '#1bbde5';
        }
        if (value >= -3 && value < 0) {
            return '#17cde8';
        }
        if (value === 0) {
            return '#bbbaba';
        }
        if (value > 0 && value <= 3) {
            return '#c3da00';
        }
        if (value > 3 && value <= 6) {
            return '#cfcd02';
        }
        if (value > 6 && value <= 9) {
            return '#e3ba18';
        }
        if (value > 9 && value <= 12) {
            return '#eda01a';
        }
        if (value > 12 && value <= 15) {
            return '#ec8a17';
        }
        if (value > 15 && value <= 18) {
            return '#f17109';
        }
        if (value > 18 && value <= 21) {
            return '#f1580c';
        }
        if (value > 21 && value <= 24) {
            return '#e63702';
        }
        if (value > 24 && value <= 27) {
            return '#c92602';
        }
        if (value > 27 && value <= 30) {
            return '#ab0e00';
        }
        if (value > 30) {
            return '#8a0118';
        }

    }

    // Free, key-less APIs:
    //   weather:  Open-Meteo        https://open-meteo.com/
    //   city name: BigDataCloud     https://www.bigdatacloud.com/free-api/free-reverse-geocode-to-city-api
    // Free, key-less APIs:
    //   weather:          Open-Meteo     https://open-meteo.com/
    //   city name / IP:   BigDataCloud   https://www.bigdatacloud.com/free-api/
    //   IP (fallback):    GeoJS          https://www.geojs.io/
    const DEFAULT_LOCATION = { lat: 50.4501, lon: 30.5234, city: 'Киев', source: 'по умолчанию' };
    const CITY_CACHE_KEY = 'pult_weather_city';
    const LOCATION_CACHE_KEY = 'pult_weather_auto_location';
    const LOCATION_REFRESH_INTERVAL = 30 * 60 * 1000;

    // WMO weather interpretation codes -> icon classes (img/weather/N.png)
    function determineClassByWmoCode(code, isDay) {
        switch (code) {
            case 0: case 1: return 'weather-1';                       // clear
            case 2: return isDay ? 'weather-5' : 'weather-2';          // partly cloudy
            case 3: case 45: case 48: return 'weather-2';              // overcast, fog
            case 51: case 53: case 55: case 61: case 63: case 65: return 'weather-3'; // drizzle, rain
            case 80: case 81: case 82: return isDay ? 'weather-10' : 'weather-3';    // rain showers
            case 56: case 57: case 66: case 67: return 'weather-7';    // freezing drizzle / rain
            case 71: case 73: case 75: case 77: return 'weather-11';   // snow
            case 85: case 86: return isDay ? 'weather-8' : 'weather-11'; // snow showers
            case 95: case 96: case 99: return 'weather-4';             // thunderstorm
            default: return 'weather-2';
        }
    }

    function getPosition() {
        return $q(resolve => {
            if (!navigator.geolocation) {
                resolve(null);
                return;
            }
            // the browser may never answer (e.g. a pending permission prompt) - don't wait forever
            const timer = setTimeout(() => resolve(null), 8000);
            navigator.geolocation.getCurrentPosition(
                pos => { clearTimeout(timer); resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }); },
                () => { clearTimeout(timer); resolve(null); },
                { timeout: 8000, maximumAge: 60 * 60 * 1000 }
            );
        });
    }

    function round2(x) {
        return Math.round(x * 100) / 100;
    }

    function getCity(position) {
        const key = round2(position.lat) + ',' + round2(position.lon);
        try {
            const cached = JSON.parse(localStorage.getItem(CITY_CACHE_KEY) || 'null');
            if (cached && cached.key === key && cached.city) {
                return $q.when(cached.city);
            }
        } catch (e) { }

        return $http.get('https://api.bigdatacloud.net/data/reverse-geocode-client', {
            params: { latitude: position.lat, longitude: position.lon, localityLanguage: 'ru' },
            timeout: 10000
        }).then(response => {
            const d = response.data || { };
            const city = d.city || d.locality || d.principalSubdivision || '';
            if (city) {
                localStorage.setItem(CITY_CACHE_KEY, JSON.stringify({ key, city }));
            }
            return city || 'Погода';
        }, () => 'Погода');
    }

    // Approximate location by IP address (used when the browser geolocation is unavailable)
    function getIpLocation() {
        return $http.get('https://api.bigdatacloud.net/data/reverse-geocode-client', {
            params: { localityLanguage: 'ru' },
            timeout: 10000
        }).then(response => {
            const d = response.data || { };
            if (typeof d.latitude !== 'number' || typeof d.longitude !== 'number') {
                throw new Error('no ip location');
            }
            return {
                lat: d.latitude,
                lon: d.longitude,
                city: d.city || d.locality || d.principalSubdivision || 'Погода',
                source: 'по IP-адресу'
            };
        }).catch(() => {
            return $http.get('https://get.geojs.io/v1/ip/geo.json', { timeout: 10000 }).then(response => {
                const d = response.data || { };
                const lat = parseFloat(d.latitude);
                const lon = parseFloat(d.longitude);
                if (isNaN(lat) || isNaN(lon)) {
                    throw new Error('no ip location');
                }
                return { lat, lon, city: d.city || d.region || 'Погода', source: 'по IP-адресу' };
            });
        });
    }

    let pendingAutoLocation = null;

    function resolveAutoLocation() {
        if (pendingAutoLocation) {
            return pendingAutoLocation; // one detection at a time, shared by all callers
        }
        pendingAutoLocation = getPosition().then(position => {
            if (position) {
                return getCity(position).then(city => ({
                    lat: position.lat, lon: position.lon, city, source: 'геолокация браузера'
                }));
            }
            return getIpLocation();
        }).catch(() => null).then(location => {
            if (!location) {
                return DEFAULT_LOCATION;
            }
            location.ts = Date.now();
            localStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(location));
            return location;
        }).finally(() => {
            pendingAutoLocation = null;
        });
        return pendingAutoLocation;
    }

    // Use the last detected location right away and refresh it in the background
    // (detection can take several seconds).
    function getAutoLocation(force) {
        let cached = null;
        try {
            cached = JSON.parse(localStorage.getItem(LOCATION_CACHE_KEY) || 'null');
        } catch (e) { }

        if (!force && cached && typeof cached.lat === 'number' && typeof cached.lon === 'number') {
            if (!cached.ts || Date.now() - cached.ts > LOCATION_REFRESH_INTERVAL) {
                resolveAutoLocation().catch(() => { });
            }
            return $q.when(cached);
        }
        return resolveAutoLocation();
    }

    function getLocation(force) {
        return widgetSettingsService.get().then(settings => {
            const city = settings.weather.city;
            if (settings.weather.mode === 'city' && city) {
                return { lat: city.lat, lon: city.lon, city: city.name, source: 'выбран вручную' };
            }
            return getAutoLocation(force);
        });
    }

    function fetchWeather(force) {
        return getLocation(force).then(location => {
            return $http.get('https://api.open-meteo.com/v1/forecast', {
                params: {
                    latitude: location.lat,
                    longitude: location.lon,
                    current: 'temperature_2m,weather_code,is_day',
                    timezone: 'auto'
                },
                timeout: 15000
            }).then(response => {
                const current = response.data && response.data.current;
                if (!current || typeof current.temperature_2m !== 'number') {
                    throw new Error('bad weather response');
                }
                const data = {
                    city: location.city,
                    temperature: Math.round(current.temperature_2m),
                    code: current.weather_code,
                    isDay: current.is_day === 1
                };
                customTileDataService.updateData('weather', Object.assign({ }, data));
                return data;
            });
        });
    }

    function formatWeatherData(data) {
        if (!data || typeof data.temperature !== 'number') {
            return undefined;
        }

        // avoid "-0"
        const temperature = data.temperature === 0 ? 0 : data.temperature;

        return {
            city: data.city,
            temperature: temperature,
            weatherIconClass: determineClassByWmoCode(data.code, data.isDay),
            temperatureColor: determineColorByTemperature(temperature)
        };
    }

    void determineClassByWeatherStatus;

    return {
        getLocation: getLocation,
        // force: re-detect the location (after the settings were changed)
        request: function (force) {
            return fetchWeather(force)
                .catch(() => customTileDataService.getData('weather'))
                .then(formatWeatherData);
        }
    };
}];
},{}],
"202":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$timeout", "boardsService", "boardsSettingsService", function($window, $timeout, boardsService, boardsSettingsService) {

    function highlight(key, effect) {
        var element = $window.document.querySelector('*[data-highlight="'+ key +'"] .tile-component');

        if (element) {
            element.classList.add(effect);
            $timeout(function () {
                element.classList.remove(effect);
            }, 2000);
        }
    }

    return {
        highlightTile(tileInfo) {
            if (tileInfo.boardIndex === boardsSettingsService.activeBoardIndex) {
                highlight(tileInfo.tileId, 'ripple');
            } else {
                boardsService.choose(tileInfo.boardIndex);
                $timeout(function() {
                    highlight(tileInfo.tileId, 'ripple');
                }, 200);
            }
        }
    };
}];
},{}],
"203":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", "$http", function($window, $http) {
    return {
        loadBlob(url, timeout) {
            return $http.get(url, {
                responseType: 'blob',
                cache: true,
                timeout
            });
        },
        load(url, timeout) {
            return this.loadBlob(url, timeout).then(function(response) {
                return $window.URL.createObjectURL(response.data);
            });
        },
        unload(blob) {
            return blob && $window.URL.revokeObjectURL(blob);
        }
    };
}];
},{}],
"204":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "$timeout", "tabService", function($rootScope, $timeout, tabService) {

    function expandAndOpen(url, data) {
        if (data.event.which === 2) {
            return tabService.create({ url: url, active: false });
        }

        $rootScope.$emit('tile:expand', {tileEvent: data.event, color: data.color});
        $timeout(function() {
            tabService.update({url: url});
        }, 160); //160 - duration of tile expanding animation
    }

    return {
        handleAction: function(action, url, data) {
            switch (action) {
                case 'expand-and-open':
                    expandAndOpen(url, data);
                    break;
                default:
                    expandAndOpen(url, data);
                    break;
            }
        }
    };
}];
},{}],
"205":[function(require,module,exports){
"use strict";

// Talks to the in-page backend (js/background.js loaded in the same page) instead of a
// background page. Notifications from backends running in other open tabs arrive through
// chrome.runtime.onMessage.
module.exports = /*@ngInject*/ ["$rootScope", "$q", "$chrome", function($rootScope, $q, $chrome) {
    var backend = window.__ntpBackend;
    var tabIdPromise = $q(resolve => {
        $chrome.tabs.getCurrent(tab => resolve(tab ? tab.id : -1));
    });

    function getSenderId() {
        return tabIdPromise;
    }

    function handleNotification(message) {
        getSenderId().then(senderId => {
            if (message.originatorId && message.originatorId !== senderId) {
                switch (message.type) {
                    case 'themes_updated':
                        $rootScope.$broadcast('background:themes-updated', message.data);
                        break;
                    case 'custom_theme_applied':
                        $rootScope.$broadcast('background:preset-theme-applied');
                        break;
                    case 'preset_tiles_applied':
                        $rootScope.$broadcast('background:tiles-changed');
                        break;
                    case 'preset_applied':
                        $rootScope.$emit('presets:applied');
                        break;
                    case 'email_info':
                        $rootScope.$applyAsync(function() { $rootScope.$emit('email:info', message.data || {}); });
                        break;
                    case 'tiles_saved':
                        $rootScope.$broadcast('background:tiles-changed');
                        break;
                    default:
                        break;
                }
            }
        });
    }

    backend.listeners.push(handleNotification);
    $chrome.runtime.onMessage.addListener(function(message) {
        if (message && message.originatorId !== undefined) {
            handleNotification(message);
        }
        return false;
    });

    function send(message) {
        return $q(function(resolve) {
            $q.all([ getSenderId(), $q.when(backend.ready) ]).then(results => {
                var sender = { tab: { id: results[0] } };
                var handled = backend.handler(message, sender, function(response) {
                    resolve(response);
                });

                if (handled === false && !message.noReply) {
                    resolve(undefined);
                }
            });
        });
    }

    return {
        send: function(/*optional*/extensionId, message) {
            if (typeof extensionId === 'string') {
                return $q.when(undefined); // messages to other (Mail.ru) extensions are not supported
            }

            return send(extensionId);
        }
    };
}];
}
,{}],
"206":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$rootScope", "switchZoneService", function($rootScope, switchZoneService) {
    var overlays = {
        onboarding: false,
        search: false,
        modal: false
    };

    $rootScope.$on('ngDialog.opened', function() {
        overlays.modal = true;
    });

    $rootScope.$on('ngDialog.closed', function() {
        overlays.modal = false;
    });

    return {
        get visible() {
            return Object.keys(overlays).some(function(overlayType) {
                return overlays[overlayType] === true;
            });
        },

        show: function(type) {
            overlays[type] = true;
            switchZoneService.disable();
        },

        hide: function(type) {
            overlays[type] = false;
            switchZoneService.enable();
        }
    };
}];
},{}],
"207":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["messagingService", function(messagingService) {
    let values = { };
    let valuesPromise;

    function load() {
        valuesPromise = messagingService.send({ type: 'get_specific_values' }).then(_values => {
            values = _values;
        });
    }

    load();

    return {
        getValue(name) {
            return values[name];
        },
        getValueAsync(name) {
            return valuesPromise.then(() => this.getValue(name));
        }
    };
}];
},{}],
"208":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$q", "$chrome", function($q, $chrome) {
    return {
        update: function(options) {
            return $q(function(resolve) {
                $chrome.tabs.update(options, function(tab) {
                    resolve(tab);
                });
            });
        },
        create: function(options) {
            return $q(function(resolve) {
                $chrome.tabs.create(options, function(tab) {
                    resolve(tab);
                });
            });
        },
        getOpenTabs: function(windowId) {
            const re = /^(?!https?:)/i; // only real web pages

            return $q(resolve => {
                $chrome.tabs.query(windowId ? { windowId } : { currentWindow: true }, tabs => {
                    resolve(tabs.filter(item => {
                        return !(re.test(item.url));
                    }));
                });
            });
        }
    };
}];
},{}],
"209":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$location", function($location) {
    const params = $location.search();

    return {
        getParam(key) {
            const hasParam = params.hasOwnProperty(key);

            if (hasParam) {
                return params[key];
            }

            return undefined;
        },
        removeParam(key) {
            const hasParam = params.hasOwnProperty(key);

            if (hasParam) {
                $location.search(key, null);
            }
        }
    };
}];
},{}],
"210":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {

    return {
        addWatchedProperty(options) {
            options = options || { };

            const privateName = `_${options.propName}`;

            Object.defineProperty(options.obj, privateName, {
                value: options.initialValue,
                writable: true,
                enumerable: true,
                configurable: true
            });

            Object.defineProperty(options.obj, options.propName, {
                get() {
                    return this[privateName];
                },
                set(newValue) {
                    this[privateName] = newValue;

                    //Call method on update
                    options.onChange(this[privateName]);
                },
                enumerable: true,
                configurable: true
            });
        }
    };
};
},{}],
"211":[function(require,module,exports){
"use strict";

var arrayUtils = require('../../../common/utils/array');

module.exports = /*@ngInject*/ function() {
    return arrayUtils;
};
},{"../../../common/utils/array":259}],
"212":[function(require,module,exports){
"use strict";

var fn = require('../../../common/utils/async-foreach');

module.exports = function() {
    return fn;
};
},{"../../../common/utils/async-foreach":260}],
"213":[function(require,module,exports){
"use strict";

var chromeFactory = require('../../../common/factory/chrome-factory');

module.exports = /*@ngInject*/ chromeFactory;
},{"../../../common/factory/chrome-factory":230}],
"214":[function(require,module,exports){
"use strict";

const colorUtils = require('../../../common/utils/color-utils');

module.exports = /*@ngInject*/ function() {
    return colorUtils;
};

},{"../../../common/utils/color-utils":261}],
"215":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$chrome", function($chrome) {
    return {
        extensionId: $chrome.runtime.id,
        version: $chrome.runtime.getManifest().version
    };
}];
}
,{}],
"216":[function(require,module,exports){
"use strict";

var fileSystem = require('../../../common/utils/file-system');

module.exports = /*@ngInject*/ function() {
    return fileSystem;
};

},{"../../../common/utils/file-system":264}],
"217":[function(require,module,exports){
"use strict";

var guid = require('../../../common/utils/guid');

module.exports = /*@ngInject*/ function() {
    return guid;
};
},{"../../../common/utils/guid":265}],
"218":[function(require,module,exports){
"use strict";

const imageUtils = require('../../../common/utils/image-utils');

module.exports = /*@ngInject*/ function() {
    return imageUtils;
};

},{"../../../common/utils/image-utils":266}],
"219":[function(require,module,exports){
"use strict";

var objectUtils = require('../../../common/utils/object-utils');

module.exports = /*@ngInject*/ function() {
    return objectUtils;
};

},{"../../../common/utils/object-utils":267}],
"220":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ function() {
    return window.RGBaster;
};
},{}],
"221":[function(require,module,exports){
"use strict";

var siteSerializer = require('../../../common/serialization/tile-serializer');

module.exports = /*@ngInject*/ function() {
    return siteSerializer;
};
},{"../../../common/serialization/tile-serializer":250}],
"222":[function(require,module,exports){
"use strict";

module.exports = /*@ngInject*/ ["$window", function($window) {
    return $window.Snap;
}];
},{}],
"223":[function(require,module,exports){
"use strict";

const themeImageService = require('../../../common/services/theme-image-service');

module.exports = /*@ngInject*/ function() {
    return themeImageService;
};

},{"../../../common/services/theme-image-service":252}],
"224":[function(require,module,exports){
"use strict";

var urlUtils = require('../../../common/utils/url-utils');

module.exports = /*@ngInject*/ function() {
    return urlUtils;
};
},{"../../../common/utils/url-utils":271}],
"225":[function(require,module,exports){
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
"226":[function(require,module,exports){
module.exports = {
    URL: 'url',
    COLLECTIONS: 'collections',
    NOTIFICATIONS: 'notifications',
    PROMO: 'promo'
};
},{}],
"227":[function(require,module,exports){
module.exports = {
    VK: 'vk',
    MM: 'mm',
    OK: 'ok',
    TW: 'tw'
};
},{}],
"228":[function(require,module,exports){
module.exports = {
    MAX_FULL_IMAGE_WIDTH: 2560,
    MAX_FULL_IMAGE_HEIGHT: 1440,
    MAX_PREVIEW_WIDTH: 135,
    MAX_PREVIEW_HEIGHT: 76,
    MAX_ACCEPTABLE_RATIO_DIFF: 0.1,
    COMMON_RATIO: 16 / 9
};
},{}],
"229":[function(require,module,exports){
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
"230":[function(require,module,exports){
"use strict";

module.exports = function() {
    return window.chrome;
};
},{}],
"231":[function(require,module,exports){
"use strict";

module.exports = function() {
    return window.localStorage;
};
},{}],
"232":[function(require,module,exports){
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
},{"../models/blank-tile":234,"../models/currency-tile":235,"../models/decorated-site-tile":236,"../models/email-tile":237,"../models/horo-tile":240,"../models/media-tile":241,"../models/music-tile":242,"../models/promo-tile":244,"../models/showcase-tile":245,"../models/tile-type":248,"../models/weather-tile":249,"../services/social-service":251,"../utils/url-utils":271,"./../special/special-tile-factory":255}],
"233":[function(require,module,exports){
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
},{"../utils/guid":265,"./../utils/url-utils":271,"./tile-type":248}],
"234":[function(require,module,exports){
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
},{"./base-tile":233,"./tile-type":248}],
"235":[function(require,module,exports){
"use strict";

const BaseTile = require('./base-tile');
const TileType = require('./tile-type');

class CurrencyTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.CURRENCY;
        this._url = 'https://www.google.com/search?q=%D0%BA%D1%83%D1%80%D1%81+%D0%B2%D0%B0%D0%BB%D1%8E%D1%82';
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

},{"./base-tile":233,"./tile-type":248}],
"236":[function(require,module,exports){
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
},{"./site-tile":246,"./tile-type":248}],
"237":[function(require,module,exports){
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
},{"./base-tile":233,"./tile-type":248}],
"238":[function(require,module,exports){
"use strict";

module.exports = {
    COUNT: 'count',
    TIME: 'time',
    DEFAULT: 'default'
};
},{}],
"239":[function(require,module,exports){
"use strict";

module.exports = {
    HINT: 'hint',
    ONBOARDING: 'onboarding',
    DEFAULT: 'default'
};
},{}],
"240":[function(require,module,exports){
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

},{"./base-tile":233,"./tile-type":248}],
"241":[function(require,module,exports){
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

},{"../../common/utils/url-utils":271,"./decorated-site-tile":236,"./tile-type":248}],
"242":[function(require,module,exports){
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
},{"./base-tile":233,"./tile-type":248}],
"243":[function(require,module,exports){
"use strict";

module.exports = {
    OPEN: 'open',
    ADD_TO_GRID: 'add_to_grid',
    ADD_TO_GRID_AND_OPEN: 'add_to_grid_and_open',
    ADD_PRESET: 'add_preset'
};
},{}],
"244":[function(require,module,exports){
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
},{"../../common/utils/object-utils":267,"./site-tile":246,"./tile-type":248}],
"245":[function(require,module,exports){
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
},{"./base-tile":233,"./tile-type":248}],
"246":[function(require,module,exports){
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

    get customTitle() {
        return this._customTitle;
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
},{"../../common/utils/url-utils":271,"./base-tile":233,"./tile-type":248}],
"247":[function(require,module,exports){
"use strict";

module.exports = {
    MAX_BOARDS_COUNT: 20,
    MAX_TILES_COUNT: 12,
    ABSOLUTELY_MAX_TILES_COUNT: 24
};
},{}],
"248":[function(require,module,exports){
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
"249":[function(require,module,exports){
"use strict";

const BaseTile = require('./base-tile');
const TileType = require('./tile-type');

class WeatherTile extends BaseTile {
    constructor(source) {
        super(source);

        this._type = TileType.WEATHER;
        this._url = source.url || 'https://www.google.com/search?q=%D0%BF%D0%BE%D0%B3%D0%BE%D0%B4%D0%B0';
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

},{"./base-tile":233,"./tile-type":248}],
"250":[function(require,module,exports){
"use strict";

var factory = require('../factory/tile-factory');

module.exports = {
    deserialize: function(tiles) {
        return tiles.map(function(tileJson) {
            return factory.create(tileJson);
        });
    },
    serialize: function(tiles) {
        return tiles.map(function(tileInstance) {
            return tileInstance ? tileInstance.json() : '';
        });
    }
};
},{"../factory/tile-factory":232}],
"251":[function(require,module,exports){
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
},{"../constants/social-networks":227,"../utils/url-utils":271}],
"252":[function(require,module,exports){
"use strict";

const imageUtils = require('./../utils/image-utils');
const fileSystem = require('./../utils/file-system');

const themesConstants = require('./../constants/themes');

const outputOptions = {
    format: 'blob',
    type: 'image/jpeg',
    quality: 0.9
};

function fileToImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = loadEvent => {
            const img = new Image();
            img.src = loadEvent.target.result;

            img.onload = () => {
                resolve(img);
            };
            img.onerror = reject;
        };

        reader.readAsDataURL(file);
    });
}

function convertToImage(input) {
    if (input instanceof File || input instanceof Blob) {
        return fileToImage(input);
    } else if (input instanceof Image) {
        return Promise.resolve(input);
    }

    return imageUtils.loadImg(input);
}

function convertToFile(input) {
    if (input instanceof File || input instanceof Blob) {
        return Promise.resolve(input);
    } else if (input instanceof Image) {
        return imageUtils.convertToFile(input, outputOptions);
    }

    return imageUtils.loadImg(input).then(img => imageUtils.convertToFile(img, outputOptions));
}

function createFullImage(imgObj, name) {
    return convertToImage(imgObj).then(image => {
        const imageWidth = image.width;
        const imageRatio = image.width / image.height;
        const ratioDiff = Math.abs(imageRatio - themesConstants.COMMON_RATIO);

        if (imageWidth < themesConstants.MAX_FULL_IMAGE_WIDTH && ratioDiff < themesConstants.MAX_ACCEPTABLE_RATIO_DIFF) {
            return convertToFile(imgObj);
        }

        return imageUtils.fit(image, themesConstants.MAX_FULL_IMAGE_WIDTH, themesConstants.MAX_FULL_IMAGE_HEIGHT, outputOptions);
    }).then(file => {
        return fileSystem.saveFile(file, name).then(dataUrl => {
            return dataUrl;
        });
    });
}

function createPreviewImage(imgObj, name) {
    return convertToImage(imgObj).then(image => {
        return imageUtils.fit(image, themesConstants.MAX_PREVIEW_WIDTH, themesConstants.MAX_PREVIEW_HEIGHT, outputOptions);
    }).then(file => {
        const previewName = name + 'preview';

        return fileSystem.saveFile(file, previewName).then(dataUrl => {
            return dataUrl;
        });
    });
}


module.exports = {
    createFullImage,
    createPreviewImage
};
},{"./../constants/themes":228,"./../utils/file-system":264,"./../utils/image-utils":266}],
"253":[function(require,module,exports){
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
},{"./special-tile":257}],
"254":[function(require,module,exports){
"use strict";

const SpecialTile = require('./special-tile');

class NewYearTile extends SpecialTile {
    constructor(source) {
        super(source);
    }
}

module.exports = NewYearTile;
},{"./special-tile":257}],
"255":[function(require,module,exports){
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
},{"./iframe-tile":253,"./ny-tile":254,"./special-tile-type":256}],
"256":[function(require,module,exports){
"use strict";

module.exports = {
    DEFAULT: 'special',
    NEW_YEAR: 'new-year',
    IFRAME: 'iframe'
};
},{}],
"257":[function(require,module,exports){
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
},{"./../models/base-tile":233,"./special-tile-type":256}],
"258":[function(require,module,exports){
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
},{"../../common/utils/url-utils":271}],
"259":[function(require,module,exports){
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
},{"./async-foreach":260}],
"260":[function(require,module,exports){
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
"261":[function(require,module,exports){
"use strict";

module.exports = {

    createRgbaString(r, g, b, a) {
        return `rgba(${r}, ${g}, ${b}, ${a})`;
    },

    getRgbFromString(colorStr) {

        function hexToDecimal(hex) {
            return parseInt(hex, 16);
        }

        //check rgb case: rgb(255, 255, 255) or 255, 255, 255

        const rgbMatchArr = colorStr.match(/\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*/i);

        if (Array.isArray(rgbMatchArr) && rgbMatchArr.length > 3) {
            return {
                r: rgbMatchArr[1],
                g: rgbMatchArr[2],
                b: rgbMatchArr[3]
            };
        }

        //check 6-digits hexadecimal case: #ffffff

        const hex6MatchArr = colorStr.match(/#([\dabcdef]{6})/i);

        if (Array.isArray(hex6MatchArr) && hex6MatchArr.length > 1) {
            const color6 = hex6MatchArr[1];
            return {
                r: hexToDecimal(color6.substring(0, 2)),
                g: hexToDecimal(color6.substring(2, 4)),
                b: hexToDecimal(color6.substring(4, 6))
            };
        }

        //check 3-digits hexadecimal case: #fff

        const hex3MatchArr = colorStr.match(/#([\dabcdef]{3})/i);

        if (Array.isArray(hex3MatchArr) && hex3MatchArr.length > 1) {
            const color3 = hex3MatchArr[1];
            return {
                r: hexToDecimal(color3[0] + color3[0]),
                g: hexToDecimal(color3[1] + color3[1]),
                b: hexToDecimal(color3[2] + color3[2])
            };
        }
    }
};

},{}],
"262":[function(require,module,exports){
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
"263":[function(require,module,exports){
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
"264":[function(require,module,exports){
"use strict";

function writeFile(localPath, data) {
    return new Promise(function(resolve, reject) {
        if (fileSystem === undefined) {
            return reject();
        }

        fileSystem.root.getFile(localPath, {create: true}, function (fileEntry) {

            fileEntry.createWriter(function (fileWriter) {

                fileWriter.onwriteend = function (e) {
                    resolve();
                };

                fileWriter.onerror = function (e) {
                    reject();
                };

                fileWriter.write(data, {type: data.type});
            }, reject);

        }, reject);
    });
}

function readFile(localPath) {
    return new Promise(function(resolve, reject) {
        if (fileSystem === undefined) {
            return reject();
        }

        fileSystem.root.getFile(localPath, {create: false}, function (fileEntry) {
            resolve(fileEntry.toURL());
        }, reject);
    }).then(function(data) {
        return data;
    }, function() {
        return undefined;
    });
}

window.requestFileSystem  = window.requestFileSystem || window.webkitRequestFileSystem;
if (window.requestFileSystem) {
    window.requestFileSystem(window.PERSISTENT, 50*1024*1024 /*50MB*/, function(fs) {
        fileSystem = fs;
    }, function() {
        fileSystem = undefined;
    });
}

var fileSystem;

// Firefox has no FileSystem API: the image is kept as a data URL in the theme settings
// (stored in extension storage, survives restarts).
function blobToDataUrl(data) {
    return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function() { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsDataURL(data);
    });
}

module.exports = !window.requestFileSystem ? {
    saveFile: function(data) {
        return blobToDataUrl(data);
    },
    getDataUrl: function() {
        return Promise.resolve(undefined);
    }
} : {
    saveFile: function(data, localPath) {
        return writeFile(localPath, data)
            .then(function() {
                return readFile(localPath);
            });
    },
    getDataUrl: function(localPath) {
        return readFile(localPath);
    }
};
},{}],
"265":[function(require,module,exports){
"use strict";

module.exports = function() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random()*16|0, v = c == 'x' ? r : (r&0x3|0x8);
        return v.toString(16);
    });
};
},{}],
"266":[function(require,module,exports){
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
},{"./dominant-color":262}],
"267":[function(require,module,exports){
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
"268":[function(require,module,exports){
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
        if (!HTMLCanvasElement.prototype.toBlob) {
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
"269":[function(require,module,exports){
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
},{"./array-builder":258,"./extend":263,"./url-utils":271}],
"270":[function(require,module,exports){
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
"271":[function(require,module,exports){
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
},{"normalize-url":276,"punycode":283}],
"272":[function(require,module,exports){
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
"273":[function(require,module,exports){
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
"274":[function(require,module,exports){
'use strict';

exports.decode = exports.parse = require('./decode');
exports.encode = exports.stringify = require('./encode');

},{"./decode":272,"./encode":273}],
"275":[function(require,module,exports){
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

},{"punycode":283,"querystring":274}],
"276":[function(require,module,exports){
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

},{"object-assign":277,"prepend-http":278,"punycode":283,"query-string":279,"sort-keys":281,"url":275}],
"277":[function(require,module,exports){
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
"278":[function(require,module,exports){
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
"279":[function(require,module,exports){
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

},{"object-assign":277,"strict-uri-encode":280}],
"280":[function(require,module,exports){
'use strict';
module.exports = function (str) {
	return encodeURIComponent(str).replace(/[!'()*]/g, function (c) {
		return '%' + c.charCodeAt(0).toString(16).toUpperCase();
	});
};

},{}],
"281":[function(require,module,exports){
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

},{"is-plain-obj":282}],
"282":[function(require,module,exports){
'use strict';
var toString = Object.prototype.toString;

module.exports = function (x) {
	var prototype;
	return toString.call(x) === '[object Object]' && (prototype = Object.getPrototypeOf(x), prototype === null || prototype === Object.getPrototypeOf({}));
};

},{}],
"283":[function(require,module,exports){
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
"900":[function(require,module,exports){
"use strict";

// Settings of the weather and currency widgets (chrome.storage.local, synced between tabs).
module.exports = /*@ngInject*/ ["$rootScope", "$q", "ngDialog", function($rootScope, $q, ngDialog) {
    const KEY = 'pult_widget_settings';
    const DEFAULTS = {
        weather: { mode: 'auto', city: null },           // mode: 'auto' | 'city'
        currency: { base: 'UAH', symbols: [ 'USD', 'EUR' ] }
    };
    const CURRENCIES = [
        [ 'UAH', 'Украинская гривна' ], [ 'USD', 'Доллар США' ], [ 'EUR', 'Евро' ],
        [ 'PLN', 'Польский злотый' ], [ 'GBP', 'Фунт стерлингов' ], [ 'CHF', 'Швейцарский франк' ],
        [ 'CZK', 'Чешская крона' ], [ 'HUF', 'Венгерский форинт' ], [ 'RON', 'Румынский лей' ],
        [ 'BGN', 'Болгарский лев' ], [ 'MDL', 'Молдавский лей' ], [ 'RUB', 'Российский рубль' ],
        [ 'BYN', 'Белорусский рубль' ], [ 'KZT', 'Казахстанский тенге' ], [ 'GEL', 'Грузинский лари' ],
        [ 'AZN', 'Азербайджанский манат' ], [ 'AMD', 'Армянский драм' ], [ 'UZS', 'Узбекский сум' ],
        [ 'TRY', 'Турецкая лира' ], [ 'ILS', 'Израильский шекель' ], [ 'AED', 'Дирхам ОАЭ' ],
        [ 'CNY', 'Китайский юань' ], [ 'JPY', 'Японская иена' ], [ 'KRW', 'Южнокорейская вона' ],
        [ 'INR', 'Индийская рупия' ], [ 'CAD', 'Канадский доллар' ], [ 'AUD', 'Австралийский доллар' ],
        [ 'SEK', 'Шведская крона' ], [ 'NOK', 'Норвежская крона' ], [ 'DKK', 'Датская крона' ]
    ].map(c => ({ code: c[0], name: c[1] }));

    let cache = null;
    let initialTab = null;

    const normalize = s => {
        s = s || { };
        const weather = Object.assign({ }, DEFAULTS.weather, s.weather);
        const currency = Object.assign({ }, DEFAULTS.currency, s.currency);
        if (weather.mode !== 'city' || !weather.city || typeof weather.city.lat !== 'number') {
            weather.mode = weather.mode === 'city' && weather.city ? 'city' : 'auto';
        }
        if (!Array.isArray(currency.symbols) || currency.symbols.length < 2) {
            currency.symbols = DEFAULTS.currency.symbols.slice();
        }
        currency.symbols = currency.symbols.slice(0, 2);
        return { weather, currency };
    };

    const get = () => {
        if (cache) {
            return $q.when(cache);
        }
        return $q(resolve => {
            chrome.storage.local.get(KEY, result => {
                cache = normalize(result && result[KEY]);
                resolve(cache);
            });
        });
    };

    const set = part => {
        return get().then(current => {
            const next = normalize({
                weather: Object.assign({ }, current.weather, part.weather),
                currency: Object.assign({ }, current.currency, part.currency)
            });
            cache = next;
            return $q(resolve => chrome.storage.local.set({ [KEY]: next }, () => resolve(next)));
        }).then(next => {
            $rootScope.$broadcast('widget-settings:changed', next);
            return next;
        });
    };

    // changes made in other tabs
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[KEY]) {
            return;
        }
        const next = normalize(changes[KEY].newValue);
        if (JSON.stringify(next) !== JSON.stringify(cache)) {
            cache = next;
            $rootScope.$applyAsync(() => $rootScope.$broadcast('widget-settings:changed', next));
        }
    });

    return {
        CURRENCIES,
        get,
        set,
        currencyName: code => (CURRENCIES.find(c => c.code === code) || { name: code }).name,
        // opens "Настройки пульта" on the given tab
        openDialog(tab) {
            initialTab = tab || 'widgets';
            ngDialog.open({
                template: '<settings-dialog></settings-dialog>',
                plain: true,
                className: 'settings-dialog',
                appendTo: 'body'
            });
        },
        takeInitialTab() {
            const tab = initialTab;
            initialTab = null;
            return tab;
        }
    };
}];
}
,{}],
"901":[function(require,module,exports){
"use strict";

/*@ngInject*/
WidgetsSettings.$inject = ["$http", "$timeout", "widgetSettingsService", "weatherService"];
function WidgetsSettings($http, $timeout, widgetSettingsService, weatherService) {
    let searchTimer = null;
    let searchId = 0;

    const cityLabel = city => {
        if (!city) {
            return '';
        }
        return [ city.name, city.admin1, city.country ].filter(Boolean)
            .filter((v, i, arr) => arr.indexOf(v) === i).join(', ');
    };

    const refreshCurrent = force => {
        this.currentLocation = null;
        weatherService.getLocation(force).then(location => {
            this.currentLocation = location;
        });
    };

    this.cityLabel = cityLabel;

    this.setAuto = () => {
        this.cityResults = [ ];
        this.cityQuery = '';
        widgetSettingsService.set({ weather: { mode: 'auto' } }).then(s => {
            this.settings = s;
            refreshCurrent(true);
        });
    };

    this.setCityMode = () => {
        this.cityMode = true;
        $timeout(() => {
            const input = document.querySelector('.widgets-settings .city-input');
            if (input) {
                input.focus();
            }
        });
    };

    this.searchCity = () => {
        const query = (this.cityQuery || '').trim();
        $timeout.cancel(searchTimer);
        if (query.length < 2) {
            this.cityResults = [ ];
            this.searchError = '';
            return;
        }
        const id = ++searchId;
        searchTimer = $timeout(() => {
            this.searching = true;
            $http.get('https://geocoding-api.open-meteo.com/v1/search', {
                params: { name: query, count: 8, language: 'ru', format: 'json' },
                timeout: 10000
            }).then(response => {
                if (id !== searchId) {
                    return;
                }
                this.cityResults = (response.data && response.data.results || []).map(r => ({
                    name: r.name,
                    admin1: r.admin1 || '',
                    country: r.country || '',
                    lat: r.latitude,
                    lon: r.longitude
                }));
                this.searchError = this.cityResults.length ? '' : 'Город не найден';
            }, () => {
                if (id === searchId) {
                    this.cityResults = [ ];
                    this.searchError = 'Не удалось выполнить поиск. Проверьте подключение к интернету.';
                }
            }).finally(() => {
                if (id === searchId) {
                    this.searching = false;
                }
            });
        }, 350);
    };

    this.chooseCity = city => {
        widgetSettingsService.set({ weather: { mode: 'city', city } }).then(s => {
            this.settings = s;
            this.cityMode = true;
            this.cityResults = [ ];
            this.cityQuery = '';
            refreshCurrent();
        });
    };

    this.saveCurrency = () => {
        widgetSettingsService.set({
            currency: { base: this.base, symbols: [ this.symbol1, this.symbol2 ] }
        }).then(s => {
            this.settings = s;
        });
    };

    this.$onInit = () => {
        this.currencies = widgetSettingsService.CURRENCIES;
        this.cityResults = [ ];
        widgetSettingsService.get().then(s => {
            this.settings = s;
            this.cityMode = s.weather.mode === 'city';
            this.base = s.currency.base;
            this.symbol1 = s.currency.symbols[0];
            this.symbol2 = s.currency.symbols[1];
            refreshCurrent();
        });
    };

    this.$onDestroy = () => {
        $timeout.cancel(searchTimer);
    };
}

module.exports = {
    template: `
        <div class="widgets-settings" ng-if="vm.settings">
            <section class="ws-block ws-weather">
                <h3 class="ws-title">Погода</h3>
                <label class="ws-radio">
                    <input type="radio" name="ws-weather-mode" ng-checked="!vm.cityMode" ng-click="vm.cityMode = false; vm.setAuto()">
                    <span>Определять местоположение автоматически</span>
                </label>
                <label class="ws-radio">
                    <input type="radio" name="ws-weather-mode" ng-checked="vm.cityMode" ng-click="vm.setCityMode()">
                    <span>Выбрать город</span>
                </label>

                <div class="ws-city" ng-if="vm.cityMode">
                    <input class="city-input" type="text" placeholder="Название города, например: Киев"
                           ng-model="vm.cityQuery" ng-change="vm.searchCity()" ng-model-options="{ debounce: 0 }">
                    <ul class="ws-city-results" ng-if="vm.cityResults.length">
                        <li ng-repeat="city in vm.cityResults" ng-click="vm.chooseCity(city)">{{ vm.cityLabel(city) }}</li>
                    </ul>
                    <div class="ws-hint" ng-if="vm.searching">Поиск…</div>
                    <div class="ws-error" ng-if="vm.searchError && !vm.searching">{{ vm.searchError }}</div>
                </div>

                <div class="ws-current">
                    <span ng-if="vm.settings.weather.mode === 'city'">Выбран город: <b>{{ vm.cityLabel(vm.settings.weather.city) }}</b></span>
                    <span ng-if="vm.settings.weather.mode !== 'city'">
                        Определено: <b ng-if="vm.currentLocation">{{ vm.currentLocation.city }}</b><span ng-if="!vm.currentLocation">определяется…</span>
                        <span class="ws-source" ng-if="vm.currentLocation.source">({{ vm.currentLocation.source }})</span>
                    </span>
                </div>
                <p class="ws-note">Данные: Open-Meteo. Автоматически место берётся из геолокации браузера,
                    а если она недоступна — приблизительно по IP-адресу.</p>
            </section>

            <section class="ws-block ws-currency">
                <h3 class="ws-title">Курсы валют</h3>
                <label class="ws-field">
                    <span class="ws-label">Моя валюта</span>
                    <select ng-model="vm.base" ng-change="vm.saveCurrency()"
                            ng-options="c.code as (c.code + ' — ' + c.name) for c in vm.currencies"></select>
                </label>
                <label class="ws-field">
                    <span class="ws-label">Первая валюта</span>
                    <select ng-model="vm.symbol1" ng-change="vm.saveCurrency()"
                            ng-options="c.code as (c.code + ' — ' + c.name) for c in vm.currencies"></select>
                </label>
                <label class="ws-field">
                    <span class="ws-label">Вторая валюта</span>
                    <select ng-model="vm.symbol2" ng-change="vm.saveCurrency()"
                            ng-options="c.code as (c.code + ' — ' + c.name) for c in vm.currencies"></select>
                </label>
                <div class="ws-current">На плитке: сколько стоит 1 {{ vm.symbol1 }} и 1 {{ vm.symbol2 }} в {{ vm.base }}</div>
                <p class="ws-note">Курсы: для гривны — официальный курс НБУ (bank.gov.ua), для рубля — ЦБ РФ,
                    для остальных валют — открытый сервис fawazahmed0/currency-api. Стрелка — изменение со вчерашнего дня.</p>
            </section>
        </div>
    `,
    bindings: { },
    controller: WidgetsSettings,
    controllerAs: 'vm'
};
}
,{}],
"902":[function(require,module,exports){
"use strict";

/*@ngInject*/
AppearanceSettings.$inject = ["$scope"];
function AppearanceSettings($scope) {
    const theme = window.uiTheme;
    this.mode = theme ? theme.get() : 'auto';
    this.systemDark = theme ? (theme.get() === 'auto' && theme.isDark()) : false;
    this.combined = !!window.PULT_PAGES;

    const sync = () => $scope.$applyAsync(() => {
        this.mode = theme.get();
        this.systemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    });
    window.addEventListener('ui-theme-changed', sync);
    $scope.$on('$destroy', () => window.removeEventListener('ui-theme-changed', sync));
    sync();

    this.setMode = mode => {
        this.mode = mode;
        if (theme) {
            theme.set(mode);
        }
    };

    // in the all-in-one extension: open our History / Bookmarks / Downloads instead of Chrome's pages
    this.ownPages = true;
    if (this.combined) {
        chrome.storage.local.get('open_own_pages', r => $scope.$applyAsync(() => {
            this.ownPages = r.open_own_pages !== false;
        }));
    }
    this.setOwnPages = value => {
        chrome.storage.local.set({ open_own_pages: !!value });
    };
}

module.exports = {
    template: `
        <div class="widgets-settings appearance-settings">
            <div class="ws-block">
                <h3 class="ws-title">Тема оформления</h3>
                <label class="ws-radio"><input type="radio" name="ui-theme" value="auto" ng-checked="vm.mode === 'auto'" ng-click="vm.setMode('auto')">
                    <span>Как в браузере или системе <span class="ws-source">(сейчас {{ vm.systemDark ? 'тёмная' : 'светлая' }})</span></span></label>
                <label class="ws-radio"><input type="radio" name="ui-theme" value="light" ng-checked="vm.mode === 'light'" ng-click="vm.setMode('light')"><span>Светлая</span></label>
                <label class="ws-radio"><input type="radio" name="ui-theme" value="dark" ng-checked="vm.mode === 'dark'" ng-click="vm.setMode('dark')"><span>Тёмная</span></label>
                <p class="ws-note" ng-if="vm.combined">Тема применяется ко всему расширению: Пульту, Истории, Закладкам, Загрузкам, Менеджеру вкладок и плееру.</p>
                <p class="ws-note" ng-if="!vm.combined">Тема применяется к окнам и меню Пульта. Фон новой вкладки выбирается отдельно, на вкладке «Фоны».</p>
            </div>
            <div class="ws-block" ng-if="false">
                <h3 class="ws-title">Страницы браузера</h3>
                <label class="ws-radio"><input type="checkbox" ng-model="vm.ownPages" ng-change="vm.setOwnPages(vm.ownPages)">
                    <span>Открывать Историю, Закладки и Загрузки из этого расширения вместо стандартных страниц Chrome</span></label>
                <p class="ws-note">Работает и для пунктов меню Chrome, и для Ctrl+H, Ctrl+Shift+O, Ctrl+J.</p>
            </div>
        </div>
    `,
    bindings: { },
    controller: AppearanceSettings,
    controllerAs: 'vm'
};
}
,{}]},{},[127]);
