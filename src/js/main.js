/*!
 * Initualize a new Angular app - v0.0.1
 * Build Date: 2017.09.08
 * Docs: http://moritzcompany.com
 * Coded @ Moritz Company
 * revised by David Moritz
 */

import { getCookie, getDeviceToken } from './utils/cookies.js';
import { trickVote, truncateName } from './utils/helpers.js';
import { computeBorda } from './utils/borda.js';
import { shouldCacheResults } from './utils/cache-helpers.js';
import { moveCandidate } from './utils/move-candidate.js';
import mc from './utils/mc.js';
import VoteFactory, { initScope } from './factories/vote-factory.js';
import { initAuth } from './auth.js';
import { initBallot, assignFieldSlugs, displayTitle } from './ballot.js';
import {
  shouldPatchGraph,
  shouldAutoUpdate,
  canSeeGraph,
  shouldUsePostCutoffPath
} from './utils/rcvis-helpers.js';
import {
  canonicalAccessibleKey,
  canonicalAccessiblePath,
  canonicalBallotKey,
  canonicalBallotPath,
  canonicalBallotUrl,
  canonicalResultsKey,
  canonicalResultsPath,
  canonicalResultsUrl,
  isLegacyBallotPath
} from './utils/ballot-links.js';

/**
 * Global setUser function — updates Angular scope with user data.
 * Called from cookie-restore (.run block) and from auth.js login/register flows.
 */
function setUser(user, nav) {
  if (window.$s) {
    window.$s.updateUser(user, nav);
  } else {
    setTimeout(function () {
      setUser(user, nav);
    }, 500);
  }
}

/* Iframe auto-resize: hosted pages can postMessage their height */
window.addEventListener('message', function (e) {
  if (e.data && e.data.iframeHeight) {
    var iframes = document.querySelectorAll('.ballot-iframe');
    for (var i = 0; i < iframes.length; i++) {
      if (iframes[i].contentWindow === e.source) {
        iframes[i].style.height = e.data.iframeHeight + 'px';
      }
    }
  }
});

// Note: mainApp module is defined in app.js
// Retrieve the existing module instead of redefining it
var mainApp = angular.module('mainApp');

// Note: mainApp.config and initial .run() are defined in app.js
// This runs after mc is defined to add it to $rootScope
mainApp.run([
  '$rootScope',
  function ($rootScope) {
    $rootScope.mc = mc;
    if (getCookie('loginId')) {
      setUser({
        id: getCookie('loginId'),
        name: getCookie('loginName'),
        clearance: getCookie('loginClearance') || 0,
        providerId: getCookie('loginProviderId') || ''
      });
    }
  }
]);


$(document).on('click', '[data-delete-vote]', function () {
  if (
    confirm('Delete this vote?\nThis action cannot be undone.\nRefresh page to see new results.')
  ) {
    $s.deleteVote(this.dataset.deleteVote);
    $(this).closest('tr').addClass('hide');
  }
});

mainApp.controller('MainCtrl', [
  '$scope',
  '$location',
  '$timeout',
  '$interval',
  '$http',
  '$sce',
  'VoteFactory',
  function MainCtrl($s, $loc, $timeout, $interval, $http, $sce, VF) {
    'use strict';

    //during development
    window.$s = $s;
    initScope($s);
    $s.displayTitle = displayTitle;
    $s.user = $s.user || {};

    $('.js-timezone-picker').timezones();
    setTimeout(function () {
      $('.js-timezone-picker').val(moment.tz.guess());
    }, 1000);

    var getVoteParam = function (navigate) {
      var param = $loc.$$path.substr(1);
      var accessibleKey = canonicalAccessibleKey($loc.$$path);
      var canonicalKey = canonicalBallotKey($loc.$$path);
      var resultsKey = canonicalResultsKey($loc.$$path);
      let key;

      if (!param) {
        $s.navigate('home');
      } else if (accessibleKey !== null) {
        if (navigate && ($s.activeLink !== 'accessible-vote' || $s.shortcode !== accessibleKey)) {
          $s.navigate('accessible-vote', accessibleKey);
        }
        return accessibleKey;
      } else if (resultsKey !== null) {
        if (navigate && ($s.activeLink !== 'results' || $s.shortcode !== resultsKey)) {
          $s.navigate('results', resultsKey);
        }
        return resultsKey;
      } else if (canonicalKey !== null) {
        if (navigate && ($s.activeLink !== 'vote' || $s.shortcode !== canonicalKey)) {
          $s.navigate('vote', canonicalKey);
        }
        return canonicalKey;
      } else if (param === 'results_json.html') {
        if (navigate) {
          $s.navigate('json');
        }
        return $loc.$$search.key;
      } else {
        key = $loc.$$hash;
      }

      if (_.find($s.navItems, { link: param })) {
        if (navigate) {
          $s.navigate(param, key);
        }

        return '';
      }

      return param;
    };

    var getContributions = function () {
      $http({
        method: 'GET',
        url: '/api/get-contributions.php'
      }).then(function (resp) {
        $s.contributions = resp.data;
      });
    };

    var resetNav = function (hide) {
      $s.navItems.map(function (item) {
        if (item.link == 'profile') {
          item.hide = !hide;
        } else if (item.link == 'register') {
          item.hide = !!hide;
        }
      });
    };

    initAuth($s, $http, $loc, resetNav, $timeout);

    // Fetch deployment feature flags (strict passwords, MFA, etc.)
    // Cached in localStorage for 24 hours; force refresh with ?refreshFeatures
    $s.features = {};
    var featureCache = null;
    var forceRefresh = window.location.search.indexOf('refreshFeatures') !== -1;
    try {
      var raw = localStorage.getItem('rcv_features');
      if (raw && !forceRefresh) {
        var parsed = JSON.parse(raw);
        if (parsed.ts && Date.now() - parsed.ts < 86400000) {
          featureCache = parsed.data;
        }
      }
    } catch (e) {}

    if (featureCache) {
      $s.features = featureCache;
    } else {
      $http.get('/api/get-features.php').then(function (resp) {
        if (resp.data && resp.data.data) {
          $s.features = resp.data.data;
          try {
            localStorage.setItem('rcv_features', JSON.stringify({ data: resp.data.data, ts: Date.now() }));
          } catch (e) {}
        }
      });
    }

    initBallot($s, $http, $sce, $timeout);

    $s.$watch(function () {
      return window.location.pathname;
    }, getVoteParam);

    //	initialize scoped variables
    _.assign($s, {
      activeLink: 'home',
      navItems: [
        {
          link: 'home',
          text: 'Home'
        },
        {
          link: 'about',
          text: 'About'
        },
        {
          link: 'create',
          text: 'Create a new Ballot!'
        },
        {
          link: 'profile',
          text: 'Profile',
          hide: true
        },
        {
          link: 'hall_of_fame',
          text: 'Hall of Fame',
          hide: true
        },
        {
          link: 'badges',
          text: 'Badges',
          hide: true
        },
        {
          link: 'code',
          text: 'Code',
          hide: true
        },
        {
          link: 'results',
          text: 'Results'
        },
        {
          link: 'register',
          text: 'Register'
        },
        {
          link: 'vote',
          text: 'Vote!'
        }
      ],
      login: {},
      newAccount: {},
      ballot: {},
      errors: {},
      success: {},
      json_display: {},
      rightNow: moment(),
      moment: moment,
      patchRcvis: false,
      uniqueCodeValid: false,
      secureCodeValid: false,
      secure: { voterCode: '' },
      profileTab: 'standard',
      hideDetails: false,
      privateResults: false,
      rcvisSlug: '',
      uniqueCode: '',
      zipCode: '',
      partyAffiliation: false,
      dateFormat: 'MMM d, y h:mm a',
      pickerFormat: 'fullDate',
      pickerOptions: {
        showWeeks: false
      },
      origin: window.location.origin,
      canonicalBallotUrl: function (key) {
        return canonicalBallotUrl(window.location.origin, key);
      },
      canonicalResultsUrl: function (key) {
        return canonicalResultsUrl(window.location.origin, key);
      },
      managedBallotFilter: function (ballot) {
        return ballot.isSecure == 1 || ballot.allowGrouping == 1;
      },
      standardBallotFilter: function (ballot) {
        return ballot.isSecure != 1 && ballot.allowGrouping != 1;
      }
    });

    _.extend($s, VF);

    $s.navigate = function (link, shortcode) {
      // Block navigation when user is forced to change password
      if ($s.forcePasswordChange && link !== 'register') {
        return;
      }

      var found = _.find($s.navItems, { link: link });
      var title = found ? found.text : 'no_title';
      $s.activeLink = link;

      // Clean up any stale tooltips appended to body
      $('.tooltip').remove();

      // Reset profile footer to default state
      $s.profileFooter = null;

      if ($('.navbar-collapse').hasClass('in')) {
        $('.navbar-collapse').collapse('hide');
      }

      switch (link) {
        case 'create':
          if (!$s.editBallot) {
            $s.ballot = $s.resetBallot();
          }
          setTimeout(function () {
            $('.js-timezone-picker').val(moment.tz.guess());
          }, 1000);
          setTimeout(function () {
            document.querySelector('[name="name"]').focus();
          });
          $s.congrats = false;
          break;
        case 'register':
          // Handle password reset token from URL (?resetToken=...)
          if ($loc.$$search.resetToken) {
            $s.resetPasswordToken = $loc.$$search.resetToken;
            $s.resetPasswordForm = {};
          }
          break;
        case 'profile':
          $s.getBallots();
          if ($s.user && $s.user.id) $s.fetchLinkedProviders();
          break;
        case 'code':
          $s.codeKey = $loc.$$search.key;
          $s.ballot.voterName = $loc.$$search.hash;
          shortcode = $loc.$$search.hash ? $s.codeKey : '';
          break;
        case 'badges':
          if (!$s.badgeCounts) $s.getBallots();
          break;
        case 'accessible-vote':
          break;
        case 'manage':
          break;
        case 'about':
          if (!$s.aboutStats) {
            $http.get('/api/get-stats.php').then(function (resp) {
              $s.aboutStats = resp.data.data;
            });
          }
          break;
        case 'hall_of_fame':
          getContributions();
          break;
        case 'json':
          shortcode = $loc.$$search.key;
          $s.patchRcvis = true;
      }

      if (shortcode) {
        $s.shortcode = shortcode;
        $s.submitShortcode();
      } else {
        $s.shortcode = '';
        $s.thanks = false;
        $s.deviceAlreadyVoted = false;
        $s.candidates = null;
        $s.secureCodeValid = false;
        $s.secure.voterCode = '';
        $s.final = false;
        $s.showText = false;
        $s.bodyText = '';
        $s.patchRcvis = false;
        $s.bordaActive = false;
        $s.bordaResults = null;
        $s.bordaTeaser = null;
        $s.voterLookup = { code: '', loading: false, error: '', result: null, displayCode: '' };
        $s.errors = {};
      }
    };

    $s.getCandidates = function () {
      $s.secureCodeValid = false;
      $s.secure.voterCode = '';
      const voterName = $s.ballot.voterName;

      $http
        .get('/api/get-candidates.php?key=' + $s.shortcode + '&t=' + Date.now())
        .then(function (resp) {
          if (typeof resp.data !== 'string' && $s.activeLink !== 'accessible-vote' && $loc.$$path !== canonicalBallotPath($s.shortcode)) {
            $loc.path(canonicalBallotPath($s.shortcode)).replace();
          }

          if (resp.data && resp.data.status === 'closed') {
            if (!resp.data.resultsRelease) {
              $s.navigate('results', $s.shortcode);
            } else {
              var release = moment.tz(resp.data.resultsRelease, 'Zulu');
              if (release > moment()) {
                $s.errors.shortcode =
                  'Voting has closed. Results will be released ' +
                  release.tz(moment.tz.guess()).format('MMM Do YYYY, h:mm a');
              } else {
                $s.navigate('results', $s.shortcode);
              }
            }
            return;
          }
          if (typeof resp.data == 'string') {
            $s.errors.shortcode = resp.data;
            return;
          }

          // Response is { ballot: {...}, candidates: [...], groupFields: [...] }
          var ballot = resp.data.ballot;
          var candidates = resp.data.candidates;

          // Set ballot metadata from dedicated ballot object
          $s.ballot = ballot;
          $s.ballotCreatedBy = ballot.createdBy;
          $s.ballotId = ballot.id;
          $s.ballot.voterName = voterName || $loc.$$search.hash;
          $s.ballot.register = parseInt(ballot.register);
          $s.ballot.allowCustom = !!parseInt(ballot.allowCustom);
          $s.ballot.hideNames = !!parseInt(ballot.hideNames);
          $s.ballot.hideDetails = !!parseInt(ballot.hideDetails);
          $s.ballot.privateResults = !!parseInt(ballot.privateResults);
          $s.ballot.showGraph = !!parseInt(ballot.showGraph);
          $s.ballot.oneDeviceOneVote = !!parseInt(ballot.oneDeviceOneVote);
          $s.ballot.isSecure = !!parseInt(ballot.isSecure);
          $s.ballot.requireSignIn = !!parseInt(ballot.requireSignIn);
          $s.ballot.orderedEntries = !!parseInt(ballot.orderedEntries);
          $s.ballot.bubbleVoting = !!parseInt(ballot.bubbleVoting);
          $s.ballot.allowGrouping = !!parseInt(ballot.allowGrouping);
          if ($s.ballot.requireSignIn && $s.user.id) {
            $s.ballot.voterName = $s.user.name;
          }
          if ($s.ballot.isSecure && $loc.$$search.code) {
            $s.secure.voterCode = $loc.$$search.code;
            $s.validateSecureCode();
          }
          $s.ballot.positions = parseInt(ballot.positions);
          if (ballot.iframeUrl && ballot.iframeUrl !== 'custom') {
            $s.ballot.iframeUrl = $sce.trustAsResourceUrl(ballot.iframeUrl);
          } else if (ballot.iframeUrl === 'custom' && ballot.customHtml) {
            $s.ballot.iframeUrl = 'custom';
            $s.ballot.customHtml = $sce.trustAsHtml(ballot.customHtml);
          }

          // Store group fields for managed ballot pre-vote gating
          $s.groupFields = resp.data.groupFields || [];
          assignFieldSlugs($s.groupFields);
          $s.groupAnswers = {};
          $s.groupAnswersSubmitted = false;

          $s.originalCandidates = candidates.map(function (entry) {
            return {
              name: entry.candidate,
              image: entry.image,
              hyperlink: decodeURIComponent(entry.hyperlink),
              color: entry.color,
              id: entry.entry_id,
              description: entry.description || '',
              hideDesc: entry.hideDesc == 1 ? 1 : 0
            };
          });
          // Initialize bubble grid state if enabled
          if ($s.ballot.bubbleVoting) {
            $s.gridSelections = {};
            $s.gridRanks = [];
            for (var r = 1; r <= $s.originalCandidates.length; r++) {
              $s.gridRanks.push(r);
            }
            $s.gridSummary = [];
          }

          if ($s.activeLink !== 'accessible-vote') {
            $s.activeLink = $loc.$$search.key ? 'code' : 'vote';
          }
          var resultsDate = ballot.resultsRelease ? moment.tz(ballot.resultsRelease, 'Zulu') : null;
          $s.resultsReady = !resultsDate || resultsDate < moment();
          $s.resultsReleaseFormatted = resultsDate
            ? resultsDate.tz(moment.tz.guess()).format('MMM Do, h:mma')
            : null;

          $s.voteCutoffMoment = ballot.voteCutoff ? moment.tz(ballot.voteCutoff, 'Zulu') : null;
          if ($s.voteCutoffMoment) {
            var cutdownInterval = $interval(function () {
              if (!$s.voteCutoffMoment) {
                $interval.cancel(cutdownInterval);
                return;
              }
              var secs = $s.voteCutoffMoment.diff(moment(), 'seconds');
              $s.cutoffSecondsLeft = secs;
              $s.cutoffMinutes = Math.floor(Math.max(0, secs) / 60);
              $s.cutoffSeconds = Math.max(0, secs) % 60;
              $s.cutoffSecondsPadded = ($s.cutoffSeconds < 10 ? '0' : '') + $s.cutoffSeconds;
              if (secs <= 0) $interval.cancel(cutdownInterval);
            }, 1000);
          }

          $s.resetCandidates();

          // Generate device fingerprint if oneDeviceOneVote is enabled
          if ($s.ballot.oneDeviceOneVote) {
            if (window.FingerprintJS) {
              FingerprintJS.load()
                .then(function (fp) {
                  return fp.get();
                })
                .then(function (result) {
                  $s.deviceFingerprint = result.visitorId;
                })
                .catch(function () {
                  $s.deviceFingerprint = getDeviceToken();
                });
            } else {
              $s.deviceFingerprint = getDeviceToken();
            }
          }
        });
    };

    $s.displayRcvisIframe = function () {
      setTimeout(function () {
        const iframe = document.createElement('iframe');
        const cacheBust = $s.graphUpdated ? $s.graphUpdated.replace(/\D/g, '') : Date.now();
        const listSize = $s.jsonObj && $s.jsonObj.results && $s.jsonObj.results.length
          ? Object.keys($s.jsonObj.results[0].tally).length
          : 0;
        const dynamicHeight = listSize || $s.roundnum || ($s.ids && $s.ids.length) || 0;
        const house = document.getElementById('iframe-house');

        iframe.id = 'iframe-' + cacheBust;
        iframe.width = '100%';
        iframe.height = 449 + 20 * dynamicHeight + 'px';
        iframe.frameborder = '0';
        iframe.style = 'border: 0';
        iframe.allowfullscreen = 'allowfullscreen';
        iframe.src = $sce.trustAsResourceUrl(
          `https://rcvis.com/ve/${$s.rcvisSlug}?vistype=barchart-interactive&increment=` + cacheBust
        );

        house.innerHTML = '';
        house.appendChild(iframe);
        const disclaimer = document.getElementById('iframe-disclaimer');

        if (disclaimer) disclaimer.remove();
      }, 100);
    };

    $s.checkGraphStatus = function () {
      var key = $s.shortcode || $s.ballot.key;
      $http
        .get('/api/check-graph-status.php?key=' + key + '&t=' + Date.now())
        .then(function (resp) {
          if (resp.data && resp.data.data) {
            var status = resp.data.data;
            $s.graphStatus = status;

            if (
              shouldAutoUpdate({
                rcvisSlug: $s.rcvisSlug,
                votesSinceUpdate: status.votesSinceUpdate,
                minutesSinceUpdate: status.minutesSinceUpdate,
                minVotes: $s.user.rcvisInfo && $s.user.rcvisInfo.minVotes,
                minMinutes: $s.user.rcvisInfo && $s.user.rcvisInfo.minMinutes
              })
            ) {
              $s.graphUpdating = true;
              $s.patchRcvis = true;
              $s.getResults();
            } else if ($s.rcvisSlug) {
              $s.displayRcvisIframe();
            }
          }
        });
    };

    $s.printResults = function () {
      window.print();
    };

    $s.withdrawCandidate = function (entry) {
      var reason = entry.withdrawReason;
      if (!reason) return;
      $http
        .post('/api/withdraw-candidate.php', {
          entryId: entry.entry_id,
          ballotId: $s.ballotId,
          createdBy: $s.user.id,
          withdraw: true,
          reason: reason
        })
        .then(function (resp) {
          if (resp.data.errors) {
            var firstKey = Object.keys(resp.data.errors)[0];
            alert(resp.data.errors[firstKey]);
            return;
          }
          $('#withdraw-modal').modal('hide');
          $s.getResults();
        });
    };

    $s.unwithdrawCandidate = function (entry) {
      $http
        .post('/api/withdraw-candidate.php', {
          entryId: entry.entry_id,
          ballotId: $s.ballotId,
          createdBy: $s.user.id,
          withdraw: false,
          reason: ''
        })
        .then(function (resp) {
          if (resp.data.errors) {
            var firstKey = Object.keys(resp.data.errors)[0];
            alert(resp.data.errors[firstKey]);
            return;
          }
          $('#withdraw-modal').modal('hide');
          $s.getResults();
        });
    };

    $s.updateGraphNow = function () {
      $s.graphUpdating = true;
      $s.patchRcvis = true;
      $s.getResults();
    };

    $s.loadFullDetails = function () {
      var key = $s.shortcode || $s.ballot.key;
      $s.loadingDetails = true;
      $s._autoShowDetails = true;
      $http.get('/api/get-votes.php?key=' + key + '&full=1&t=' + Date.now()).then(function (resp) {
        $s.loadingDetails = false;
        if (typeof resp.data == 'string' || !resp.data.votes) return;
        $s._cachedMode = false;
        $s._processFullResults(resp.data);
      });
    };

    $s.lookupVote = function () {
      var lookup = $s.voterLookup;
      var code = (lookup.code || '').trim();
      if (!$s.ballot.externalVerifyUrl && code.length !== 6) {
        lookup.error = 'Please enter a 6-character voter code.';
        return;
      }
      lookup.loading = true;
      lookup.error = '';
      lookup.result = null;
      var key = $s.shortcode || $s.ballot.key;
      $http.get('/api/lookup-vote.php?key=' + key + '&code=' + encodeURIComponent(code) + '&t=' + Date.now()).then(function (resp) {
        lookup.loading = false;
        if (resp.data.errors && resp.data.errors.code) {
          lookup.error = resp.data.errors.code;
          return;
        }
        var d = resp.data.data;
        // Build local entry map from response
        var entryMap = {};
        (d.entries || []).forEach(function (e) {
          entryMap[e.entry_id] = e;
        });
        // Resolve IDs to names
        var ranked = (d.voteIds || []).map(function (id) {
          var entry = entryMap[id];
          return entry ? entry.name : '(unknown)';
        });
        lookup.displayCode = code.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i');
        lookup.result = {
          ranked: ranked,
          date: d.date_created ? moment.utc(d.date_created).local().format('MMM D, YYYY h:mm a') : null
        };
      }, function () {
        lookup.loading = false;
        lookup.error = 'Something went wrong. Please try again.';
      });
    };

    $s.clearVoterLookup = function () {
      $s.voterLookup.error = '';
      $s.voterLookup.result = null;
    };

    $s.getResults = function () {
      var key = $s.shortcode || $s.ballot.key;
      var fullParam = $s.patchRcvis ? '&full=1' : '';
      $http.get('/api/get-votes.php?key=' + key + fullParam + '&t=' + Date.now()).then(function (resp) {
        if (typeof resp.data == 'string') {
          $s.errors.shortcode = resp.data;

          return;
        }

        if ($loc.$$path !== canonicalResultsPath(key)) {
          $loc.path(canonicalResultsPath(key)).replace();
        }

        // If cached result available, render summary immediately
        if (resp.data.cachedResult) {
          var ballot = resp.data.ballot;
          var cached = resp.data.cachedResult;

          if (ballot.createdBy && ballot.createdBy.indexOf('native:') === 0) {
            ballot.createdBy = 'guest';
          }

          $s.ballotId = ballot.id;
          $s.ballotCreatedBy = ballot.createdBy;
          $s.ballotName = ballot.ballotName;
          $s.seats = parseInt(ballot.positions);
          $s.bordaActive = ballot.bordaActive == 1 || ballot.bordaActive == '1';
          $s.bottomsUp = ballot.bottomsUp == 1 || ballot.bottomsUp == '1';
          $s.tieBreak = ballot.tieBreak;
          $s.register = ballot.register;
          $s.rcvisSlug = ballot.rcvisSlug;
          $s.rcvisId = ballot.rcvisId;
          $s.showGraph = ballot.showGraph == '1';
          $s.graphUpdated = ballot.graphUpdated;
          $s.graphUpdatedLocal = ballot.graphUpdated
            ? moment.utc(ballot.graphUpdated).local().format('MMM D, YYYY h:mm a')
            : null;
          $s.allowCustom = ballot.allowCustom;
          $s.ballotIsSecure = ballot.isSecure == 1;

          var now = moment();
          var resultsDate = ballot.resultsRelease ? moment.tz(ballot.resultsRelease, 'Zulu') : null;
          var voteCutoffDate = ballot.voteCutoff ? moment.tz(ballot.voteCutoff, 'Zulu') : null;
          $s.voteClosed = voteCutoffDate && voteCutoffDate < now;
          var ownerParam = $loc.$$search.owner;
          var isOwner =
            $s.user.id == ballot.createdBy ||
            $s.user.clearance >= 1 ||
            (ownerParam && ownerParam == ballot.createdBy);
          $s.resultsNotReleased = resultsDate && resultsDate > now;
          if (resultsDate && resultsDate > now) {
            $s.errors.shortcode =
              'The ballot you selected will not have the results released until ' +
              resultsDate.tz(moment.tz.guess()).format('MMM Do YYYY, h:mm a') +
              ' ' +
              moment.tz.guess() +
              ' Time';
            if (!isOwner) return;
          }

          $s.privateResults = ballot.privateResults == 1 && !isOwner;
          $s.hideDetails = (ballot.hideDetails == 1) && !isOwner && !$s.ballotIsSecure;
          $s.hidePromptResults = (ballot.hideDetails == 1) && !isOwner;

          $s.voteCount = cached.voteCount;
          $s._cachedMode = true;

          if (cached.type === 'borda' || $s.bordaActive) {
            $s.bordaResults = {
              winner: cached.tally && cached.tally[0] ? cached.tally[0] : null,
              tally: cached.tally || [],
              cap: cached.cap || 10,
              tieBreakApplied: cached.tieBreakApplied || false
            };
            // Build Borda top graph from cached tally
            var bordaN = $s.bordaResults.cap;
            var rankColors = ['#1a5276', '#2980b9', '#5dade2', '#85c1e9', '#aed6f1'];
            var rankColor = function (rank) {
              return rankColors[(rank - 1) % rankColors.length];
            };
            var ordinal = function (k) {
              var s = ['th', 'st', 'nd', 'rd'];
              var v = k % 100;
              return k + (s[(v - 20) % 10] || s[v] || s[0]);
            };
            var maxPts = $s.bordaResults.tally.length ? $s.bordaResults.tally[0].points : 1;
            var html = '<div class="borda-legend">';
            for (var r = 0; r < bordaN; r++) {
              html +=
                '<span><span class="borda-legend-swatch" style="background:' +
                rankColor(r + 1) +
                ';border:6px solid ' +
                rankColor(r + 1) +
                ';box-sizing:border-box"></span>' +
                ordinal(r + 1) +
                '</span>';
            }
            html += '</div>';
            $s.bordaResults.tally.forEach(function (entry) {
              var barScale = maxPts > 0 ? (entry.points / maxPts) * 100 : 0;
              html += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">';
              html +=
                '<span style="width:150px;flex-shrink:0;text-align:right;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' +
                _.escape(entry.name) +
                '">' +
                _.escape(entry.name) +
                '</span>';
              html +=
                '<div style="flex:1;background:#eee;border:1px solid #ddd;border-radius:3px;height:22px">';
              html += '<div class="borda-rank-bar" style="width:' + barScale + '%">';
              // Build segments
              var pts = entry.points || 1;
              for (var rank = 1; rank <= bordaN; rank++) {
                var count = (entry.rankCounts && entry.rankCounts[rank]) || 0;
                var contribution = count * (bordaN - rank);
                if (contribution === 0) continue;
                var widthPct = (contribution / pts) * 100;
                var segColor = rankColor(rank);
                html +=
                  '<div class="borda-rank-seg" style="width:' +
                  widthPct +
                  '%;background:' +
                  segColor +
                  ';border:11px solid ' +
                  segColor +
                  ';box-sizing:border-box" title="' +
                  count +
                  ' vote' +
                  (count !== 1 ? 's' : '') +
                  ' ranked ' +
                  ordinal(rank) +
                  ' (' +
                  contribution +
                  ' pts)"></div>';
              }
              html += '</div></div>';
              html +=
                '<span style="min-width:80px;font-size:12px;color:#666">' +
                entry.points +
                ' pts (' +
                entry.percent +
                '%)</span>';
              html += '</div>';
            });
            $s.bordaTopGraphHtml = $sce.trustAsHtml(html);
          } else {
            $s.elected = cached.elected || [];
          }

          $('.ballot-name').text(' for ' + ballot.ballotName);
          $s.final = true;

          // Show RCVis iframe if available (doesn't need vote data)
          if ($s.showGraph && !$s.bordaActive && $s.rcvisSlug) {
            $s.displayRcvisIframe();
          }
          return;
        }

        $s._processFullResults(resp.data);
      });
    };

    $s._processFullResults = function (respData) {
        var ballot = respData.ballot;
        var voteRows = respData.votes;
        var entryList = respData.entries;
        var key = $s.shortcode || $s.ballot.key;

        // Build entry map: entry_id -> { name, image, color, hyperlink }
        $s.entryMap = {};
        _.each(entryList, function (e) {
          $s.entryMap[e.entry_id] = {
            name: e.name,
            image: e.image,
            color: e.color,
            hyperlink: e.hyperlink,
            description: e.description || '',
            hideDesc: e.hideDesc == 1 ? 1 : 0
          };
        });

        // Build withdrawn entries list and lookup
        $s.withdrawnEntries = [];
        var withdrawnIds = {};
        _.each(entryList, function (e) {
          if (e.withdrawnAt) {
            $s.withdrawnEntries.push({
              entry_id: e.entry_id,
              name: e.name,
              reason: e.withdrawnReason
            });
            withdrawnIds[e.entry_id] = true;
          }
        });

        // Read ballot metadata from dedicated ballot object
        var now = moment();
        var resultsDate = ballot.resultsRelease ? moment.tz(ballot.resultsRelease, 'Zulu') : null;
        var voteCutoffDate = ballot.voteCutoff ? moment.tz(ballot.voteCutoff, 'Zulu') : null;
        $s.voteClosed = voteCutoffDate && voteCutoffDate < now;
        var createdBy = ballot.createdBy;
        $s.ballotCreatedBy = createdBy;
        $s.ballotId = ballot.id;
        var ownerParam = $loc.$$search.owner;
        var isOwner =
          $s.user.id == createdBy ||
          $s.user.clearance >= 1 ||
          (ownerParam && ownerParam == createdBy);
        $s.resultsNotReleased = resultsDate && resultsDate > now;
        $s.entryList = entryList;
        if (resultsDate && resultsDate > now) {
          $s.errors.shortcode =
            'The ballot you selected will not have the results released until ' +
            resultsDate.tz(moment.tz.guess()).format('MMM Do YYYY, h:mm a') +
            ' ' +
            moment.tz.guess() +
            ' Time';

          if (!isOwner) {
            return;
          }
        }

        var hideNames = ballot.hideNames == 1;
        var hideDetails = ballot.hideDetails == 1;
        $s.ballotIsSecure = ballot.isSecure == 1;
        $s.seats = parseInt(ballot.positions);
        $s.register = ballot.register;
        $s.rcvisSlug = ballot.rcvisSlug;
        $s.rcvisId = ballot.rcvisId;
        $s.showGraph = ballot.showGraph == '1';
        $s.ballotName = ballot.ballotName;
        $s.bordaActive = ballot.bordaActive == 1 || ballot.bordaActive == '1';
        $s.bottomsUp = ballot.bottomsUp == 1 || ballot.bottomsUp == '1';
        $s.allowCustom = ballot.allowCustom;
        $s.tieBreak = ballot.tieBreak;
        $s.graphUpdated = ballot.graphUpdated;
        $s.graphUpdatedLocal = ballot.graphUpdated
          ? moment.utc(ballot.graphUpdated).local().format('MMM D, YYYY h:mm a')
          : null;
        $s.privateResults = ballot.privateResults == 1 && !isOwner;
        $s.hideDetails = hideDetails && !isOwner && !$s.ballotIsSecure;
        $s.hidePromptResults = hideDetails && !isOwner;
        $s.voterNames = [];
        $s.voterIds = [];
        let mostRecentVote = voteRows[0].date_created;
        window.rawVotes = voteRows;
        $s.votes = voteRows.map(function (result) {
          if (mostRecentVote < result.date_created) {
            mostRecentVote = result.date_created;
          }
          if (!hideNames || isOwner) {
            $s.voterNames.push(result.abandoned == 1 && isOwner ? '(abandoned)' : result.name);
          }
          $s.voterIds.push(result.vote_id);

          return JSON.parse(result.voteIds);
        });
        // Keep unfiltered votes for Round 0 display
        var unfilteredVotes = $s.withdrawnEntries.length
          ? $s.votes.map(function (v) {
              return v.slice();
            })
          : null;
        var allIds = _.uniq(_.flatten($s.votes));
        $s.ids = allIds.filter(function (id) {
          return !withdrawnIds[id];
        });
        // Remove withdrawn candidates from vote arrays for Round 1+
        if ($s.withdrawnEntries.length) {
          $s.votes = $s.votes.map(function (vote) {
            return vote.filter(function (id) {
              return !withdrawnIds[id];
            });
          });
        }
        $s.mutableVotes = JSON.parse(JSON.stringify($s.votes));

        // Parse group data for grouped analysis
        $s.allowGrouping = ballot.allowGrouping == 1;
        $s.resultGroupFields = respData.groupFields || [];
        $s.groupResults = {};

        if ($s.allowGrouping && $s.resultGroupFields.length) {
          // Bucket votes by group answers
          var groupBuckets = {}; // { fieldId: { optionId: [voteIndex, ...] } }
          var fieldTypeMap = {};
          $s.resultGroupFields.forEach(function (field) {
            var type = field.type || 'select';
            fieldTypeMap[field.id] = type;
            groupBuckets[field.id] = {};
            if (type === 'checkbox') {
              field.options = [
                { id: 'true', label: 'True' },
                { id: 'false', label: 'False' }
              ];
            } else if (
              type === 'select' &&
              field.options.some(function (o) {
                return o.required == 0 || field.required == 0;
              })
            ) {
              if (
                !field.options.some(function (o) {
                  return o.id === '__no_answer';
                })
              ) {
                field.options.push({ id: '__no_answer', label: 'No answer' });
              }
            }
            field.options.forEach(function (opt) {
              groupBuckets[field.id][opt.id] = [];
            });
          });

          voteRows.forEach(function (row, idx) {
            if (row.group_answers) {
              var answers;
              try {
                answers =
                  typeof row.group_answers === 'string'
                    ? JSON.parse(row.group_answers)
                    : row.group_answers;
              } catch (e) {
                return;
              }
              Object.keys(fieldTypeMap).forEach(function (fieldId) {
                var type = fieldTypeMap[fieldId];
                if (type === 'text') return;
                var answer = answers[fieldId];
                if (type === 'checkbox') {
                  var key =
                    answer === true || answer === 'true' || answer === '1' ? 'true' : 'false';
                  if (groupBuckets[fieldId] && groupBuckets[fieldId][key]) {
                    groupBuckets[fieldId][key].push(idx);
                  }
                } else {
                  var optId = answer || '__no_answer';
                  if (groupBuckets[fieldId] && groupBuckets[fieldId][optId]) {
                    groupBuckets[fieldId][optId].push(idx);
                  }
                }
              });
            }
          });

          // For each field, for each option, run RCV on the filtered subset
          $s.resultGroupFields.forEach(function (field) {
            $s.groupResults[field.id] = {};
            field.options.forEach(function (opt) {
              var voteIndices = groupBuckets[field.id][opt.id];
              if (!voteIndices || !voteIndices.length) {
                $s.groupResults[field.id][opt.id] = { count: 0, elected: [], finalTally: [] };
                return;
              }
              // Build subset votes array
              var subVotes = voteIndices.map(function (i) {
                return JSON.parse(JSON.stringify($s.votes[i]));
              });
              var subIds = _.uniq(_.flatten(subVotes)).filter(function (id) {
                return !withdrawnIds[id];
              });
              // Simple final-round tally: count first choices iteratively eliminating lowest
              var tally = {};
              var eliminated = {};
              var activeVotes = subVotes.map(function (v) {
                return v.slice();
              });
              var elected = [];
              var seats = $s.seats;

              for (var round = 0; round < 100; round++) {
                tally = {};
                subIds.forEach(function (id) {
                  if (!eliminated[id]) tally[id] = 0;
                });
                activeVotes.forEach(function (vote) {
                  // Remove eliminated candidates from front
                  while (vote.length && eliminated[vote[0]]) vote.shift();
                  if (vote.length && tally[vote[0]] !== undefined) {
                    tally[vote[0]]++;
                  }
                });
                var remaining = Object.keys(tally);
                if (remaining.length <= seats) {
                  elected = remaining;
                  break;
                }
                // Check if anyone exceeds quota
                var totalActive = remaining.reduce(function (s, id) {
                  return s + tally[id];
                }, 0);
                var quota = totalActive / (seats + 1);
                var winner = remaining.find(function (id) {
                  return tally[id] > quota;
                });
                if (winner) {
                  elected.push(winner);
                  eliminated[winner] = true;
                  seats--;
                  if (seats <= 0) break;
                  continue;
                }
                // Eliminate candidate with fewest votes
                var minVotes = Infinity;
                remaining.forEach(function (id) {
                  if (tally[id] < minVotes) minVotes = tally[id];
                });
                var loser = remaining.find(function (id) {
                  return tally[id] === minVotes;
                });
                eliminated[loser] = true;
              }

              // Build final tally sorted descending
              var finalTally = Object.keys(tally)
                .map(function (id) {
                  var entry = $s.entryMap[id] || { name: id };
                  return { id: id, name: entry.name, color: entry.color, votes: tally[id] };
                })
                .sort(function (a, b) {
                  return b.votes - a.votes;
                });

              var totalVotes = finalTally.reduce(function (s, t) {
                return s + t.votes;
              }, 0);
              finalTally.forEach(function (t) {
                t.percent = totalVotes > 0 ? Math.round((t.votes / totalVotes) * 100) : 0;
              });

              $s.groupResults[field.id][opt.id] = {
                count: voteIndices.length,
                elected: elected.map(function (id) {
                  var e = $s.entryMap[id] || { name: id };
                  return e.name;
                }),
                finalTally: finalTally
              };
            });
          });
        }

        if ($s.showGraph && !$s.bordaActive && $s.votes.length >= 3) {
          var evaluateGraph = function () {
            var isCreator = $s.user.id == createdBy || $s.user.clearance >= 1;
            var creatorWithKey = isCreator && $s.user.rcvisInfo && $s.user.rcvisInfo.apiKey;
            var canSee = canSeeGraph({
              resultsDate: resultsDate,
              now: now,
              isCreator: isCreator,
              rcvisInfo: $s.user.rcvisInfo
            });

            if (canSee) {
              $s.ballotName = ballot.ballotName;
              $s.ballotId = ballot.id;

              if (shouldUsePostCutoffPath({ voteCutoffDate: voteCutoffDate, now: now })) {
                // Vote cutoff has passed: one final update if stale
                $s.patchRcvis = shouldPatchGraph({
                  rcvisSlug: $s.rcvisSlug,
                  graphUpdated: $s.graphUpdated,
                  mostRecentVote: mostRecentVote
                });
                if (!$s.patchRcvis) {
                  $s.displayRcvisIframe();
                }
              } else if ($s.rcvisSlug) {
                // Show existing graph
                $s.displayRcvisIframe();
                // For creators with key, also fetch staleness info for the update button
                if (creatorWithKey) {
                  $s.checkGraphStatus();
                }
              } else if (creatorWithKey) {
                // No graph yet but creator has key — fetch status
                $s.checkGraphStatus();
              }
            }
          };

          evaluateGraph();

          // If rcvisInfo is not yet loaded (cookie-restored session), re-evaluate once it arrives
          if (!$s.user.rcvisInfo) {
            var unwatch = $s.$watch('user.rcvisInfo', function (newVal) {
              if (newVal) {
                unwatch();
                evaluateGraph();
              }
            });
          }
        } else {
          $s.showGraphTease = $s.votes.length > 3 && (isOwner || createdBy == 'guest');
        }

        $('.ballot-name').text(' for ' + ballot.ballotName);
        $s.runTheCode(isOwner);

        // Prepend Round 0 showing withdrawn candidates with full vote table
        if ($s.withdrawnEntries.length && unfilteredVotes) {
          var r0 = '';
          var getName = function (id) {
            var name = $s.entryMap[id] ? $s.entryMap[id].name : id;
            return _.escape(name);
          };

          // Vote table matching Round N format
          if (unfilteredVotes.length < 100 || isOwner) {
            r0 += '<table class="table"><thead>Round 0 — withdrawn candidates</thead><tbody>';
            _.each(unfilteredVotes, function (vote, idx) {
              var dName = $s.voterNames[idx] || 'Vote ' + (idx + 1);
              r0 += '<tr>';
              r0 += '<th class="vote-pin-left">';
              if ($s.ballotIsSecure) {
                r0 += '<span class="voter-code">' + dName + '</span>:</th>';
              } else {
                r0 += dName + ':</th>';
              }
              r0 += '<td class="vote-pin-first"><span class="next-vote">';
              if (vote[0]) {
                var firstName = getName(vote[0]);
                if (withdrawnIds[vote[0]]) {
                  r0 += '<span class="eliminated">' + firstName + '</span>';
                } else {
                  r0 += firstName;
                }
              }
              r0 += '</span></td>';
              r0 += '<td class="vote-mid-cell"><div class="vote-mid-scroll">';
              for (var i = 1; i < vote.length; i++) {
                if (i > 1) r0 += '<span class="vote-mid-sep">|</span>';
                var cName = getName(vote[i]);
                if (withdrawnIds[vote[i]]) {
                  r0 +=
                    '<span class="vote-mid-item"><span class="eliminated">' +
                    cName +
                    '</span></span>';
                } else {
                  r0 += '<span class="vote-mid-item">' + cName + '</span>';
                }
              }
              r0 += '</div></td>';
              r0 += '</tr>';
            });
            r0 += '</tbody></table>';
          } else {
            r0 += '<hr>Round 0 Summary — withdrawn candidates<hr>';
          }

          // Tally: count first-choice votes for all candidates
          var r0tally = {};
          _.each(allIds, function (id) {
            r0tally[id] = 0;
          });
          _.each(unfilteredVotes, function (vote) {
            if (vote[0] && r0tally[vote[0]] !== undefined) {
              r0tally[vote[0]]++;
            }
          });
          var r0sorted = allIds
            .map(function (id) {
              return { id: id, name: getName(id), votes: r0tally[id] };
            })
            .sort(function (a, b) {
              return b.votes - a.votes;
            });
          _.each(r0sorted, function (c) {
            if (withdrawnIds[c.id]) {
              r0 += '<span class="eliminated">' + c.name + '</span> = ' + c.votes + '<br>';
            } else {
              r0 += c.name + ' = ' + c.votes + '<br>';
            }
          });

          // Withdrawal outcome
          _.each($s.withdrawnEntries, function (w) {
            r0 += '<br><span class="eliminated">' + _.escape(w.name) + '</span>';
            r0 += ' is withdrawn by ballot owner';
            r0 += ' — <em>' + _.escape(w.reason) + '</em>.';
          });
          r0 += '<br><br>';

          $s.outputstring = r0 + $s.outputstring;
        }

        $s.bodyText = $sce.trustAsHtml($s.outputstring);

        // Borda count computation (uses original voteRows, not mutated $s.votes)
        var bordaVotes = voteRows.map(function (row) {
          var ids = JSON.parse(row.voteIds);
          return ids.filter(function (id) {
            return !withdrawnIds[id];
          });
        });
        $s.bordaResults = computeBorda(bordaVotes, $s.ids, $s.entryMap, $s.seats);
        $s.bordaSwitchDisabled =
          $s.user.clearance >= 1 ? false : !resultsDate || resultsDate <= now;

        // Shared Borda bar helpers
        var bordaN = $s.bordaResults.cap;
        var rankColors = ['#1a5276', '#2980b9', '#5dade2', '#85c1e9', '#aed6f1'];
        var rankColor = function (rank) {
          return rankColors[(rank - 1) % rankColors.length];
        };
        var ordinal = function (k) {
          var s = ['th', 'st', 'nd', 'rd'];
          var v = k % 100;
          return k + (s[(v - 20) % 10] || s[v] || s[0]);
        };
        var buildBordaLegend = function () {
          var h = '<div class="borda-legend">';
          for (var r = 0; r < bordaN; r++) {
            h +=
              '<span><span class="borda-legend-swatch" style="background:' +
              rankColor(r + 1) +
              ';border:6px solid ' +
              rankColor(r + 1) +
              ';box-sizing:border-box"></span>' +
              ordinal(r + 1) +
              '</span>';
          }
          h += '</div>';
          return h;
        };
        var buildBordaBarSegments = function (entry) {
          var pts = entry.points || 1;
          var h = '';
          for (var rank = 1; rank <= bordaN; rank++) {
            var count = entry.rankCounts[rank] || 0;
            var contribution = count * (bordaN - rank);
            if (contribution === 0) continue;
            var widthPct = (contribution / pts) * 100;
            var segColor = rankColor(rank);
            h +=
              '<div class="borda-rank-seg" style="width:' +
              widthPct +
              '%;background:' +
              segColor +
              ';border:11px solid ' +
              segColor +
              ';box-sizing:border-box" title="' +
              count +
              ' vote' +
              (count !== 1 ? 's' : '') +
              ' ranked ' +
              ordinal(rank) +
              ' (' +
              contribution +
              ' pts)"></div>';
          }
          return h;
        };

        // Build Borda top graph HTML (with void space background)
        (function buildBordaTopGraph() {
          var br = $s.bordaResults;
          var maxPts = br.tally.length ? br.tally[0].points : 1;
          var html = buildBordaLegend();
          br.tally.forEach(function (entry) {
            var barScale = maxPts > 0 ? (entry.points / maxPts) * 100 : 0;
            html += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">';
            html +=
              '<span style="width:150px;flex-shrink:0;text-align:right;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' +
              _.escape(entry.name) +
              '">' +
              _.escape(entry.name) +
              '</span>';
            html +=
              '<div style="flex:1;background:#eee;border:1px solid #ddd;border-radius:3px;height:22px">';
            html += '<div class="borda-rank-bar" style="width:' + barScale + '%">';
            html += buildBordaBarSegments(entry);
            html += '</div></div>';
            html +=
              '<span style="min-width:80px;font-size:12px;color:#666">' +
              entry.points +
              ' pts (' +
              entry.percent +
              '%)</span>';
            html += '</div>';
          });
          $s.bordaTopGraphHtml = $sce.trustAsHtml(html);
        })();

        // Build Borda detailed results HTML
        (function buildBordaBody() {
          var br = $s.bordaResults;
          var totalVotes = bordaVotes.length;
          var html =
            '<strong>Candidates: ' + $s.ids.length + ' | Votes: ' + totalVotes + '</strong><br>';

          // Vote table
          if (totalVotes < 100 || isOwner) {
            html += '<table class="table"><thead>Full votes</thead><tbody>';
            bordaVotes.forEach(function (vote, idx) {
              var dName = $s.voterNames[idx] || 'Vote ' + (idx + 1);
              html += '<tr>';
              html += '<th class="vote-pin-left">';
              if (isOwner && !$s.ballotIsSecure) {
                html +=
                  '<span class="delete-vote-btn" data-delete-vote=' +
                  $s.voterIds[idx] +
                  '>&times;</span>';
              }
              if ($s.ballotIsSecure) {
                html += '<span class="voter-code">' + _.escape(dName) + '</span>:</th>';
              } else {
                html += _.escape(dName) + ':</th>';
              }
              html +=
                '<td class="vote-pin-first"><span class="next-vote">' +
                _.escape(vote[0] ? ($s.entryMap[vote[0]] ? $s.entryMap[vote[0]].name : vote[0]) : '') +
                '</span></td>';
              html += '<td class="vote-mid-cell"><div class="vote-mid-scroll">';
              for (var i = 1; i < vote.length; i++) {
                if (i > 1) html += '<span class="vote-mid-sep">|</span>';
                var name = $s.entryMap[vote[i]] ? $s.entryMap[vote[i]].name : vote[i];
                html += '<span class="vote-mid-item">' + _.escape(name) + '</span>';
              }
              html += '</div></td></tr>';
            });
            html += '</tbody></table>';
          }

          // Per-candidate breakdown tables
          var rankBgColors = ['#d4e6f1', '#d6eaf8', '#e0f0fa', '#ebf5fb', '#f2f9fd'];
          var rankBgColor = function (rank) {
            return rankBgColors[(rank - 1) % rankBgColors.length];
          };
          var totalRanks = $s.ids.length;
          br.tally.forEach(function (entry) {
            html += '<div class="print-together">';
            html +=
              '<h4 style="margin-top:18px;margin-bottom:6px">' + _.escape(entry.name) + '</h4>';
            html += '<table class="table table-bordered table-condensed borda-breakdown">';
            html +=
              '<thead><tr><th>Rank</th><th>Votes</th><th>Value</th><th>Total</th></tr></thead><tbody>';
            // Show scored ranks (1 to cap), collapsing consecutive 0-total rows
            var zeroStart = null;
            for (var rank = 1; rank <= bordaN; rank++) {
              var count = entry.rankCounts[rank] || 0;
              var value = bordaN - rank;
              var total = count * value;
              if (total === 0) {
                if (zeroStart === null) zeroStart = rank;
              } else {
                if (zeroStart !== null) {
                  var zeroLabel =
                    zeroStart === rank - 1
                      ? ordinal(zeroStart)
                      : ordinal(zeroStart) + ' - ' + ordinal(rank - 1);
                  html +=
                    '<tr style="background:' +
                    rankBgColor(zeroStart) +
                    ';color:#999"><td>' +
                    zeroLabel +
                    '</td><td>—</td><td>0</td><td>0</td></tr>';
                  zeroStart = null;
                }
                html += '<tr style="background:' + rankBgColor(rank) + '">';
                html += '<td>' + ordinal(rank) + '</td>';
                html += '<td>' + count + '</td>';
                html += '<td>' + value + '</td>';
                html += '<td>' + total + '</td>';
                html += '</tr>';
              }
            }
            // Flush any trailing zero-value rows within the scored range
            if (zeroStart !== null) {
              var zeroLabel =
                zeroStart === bordaN
                  ? ordinal(zeroStart)
                  : ordinal(zeroStart) + ' - ' + ordinal(bordaN);
              html +=
                '<tr style="background:' +
                rankBgColor(zeroStart) +
                ';color:#999"><td>' +
                zeroLabel +
                '</td><td>—</td><td>0</td><td>0</td></tr>';
            }
            // Collapse unscored ranks beyond the cap
            if (bordaN < totalRanks) {
              var unscoredVotes = 0;
              for (var r = bordaN + 1; r <= totalRanks; r++) {
                unscoredVotes += entry.rankCounts[r] || 0;
              }
              html +=
                '<tr style="background:#f5f5f5;color:#999"><td>Unscored</td><td>' +
                (unscoredVotes || '—') +
                '</td><td>0</td><td>0</td></tr>';
            }
            html += '</tbody>';
            html +=
              '<tfoot><tr style="font-weight:bold"><td colspan="3" style="text-align:right">Total Score</td><td>' +
              entry.points +
              '</td></tr></tfoot>';
            html += '</table>';
            html += '</div>';
          });

          // Legend + bars for detail view (hidden in print — redundant with top graph)
          html += '<div class="no-print">';
          html += buildBordaLegend();
          var maxPts = br.tally.length ? br.tally[0].points : 1;
          br.tally.forEach(function (entry) {
            var barScale = maxPts > 0 ? (entry.points / maxPts) * 100 : 0;
            html += '<div style="display:flex;align-items:center;margin-bottom:6px">';
            html +=
              '<div style="width:130px;flex-shrink:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' +
              _.escape(entry.name) +
              '">' +
              _.escape(entry.name) +
              '</div>';
            html +=
              '<div style="flex:1"><div class="borda-rank-bar" style="width:' + barScale + '%">';
            html += buildBordaBarSegments(entry);
            html += '</div></div>';
            html +=
              '<div style="width:120px;flex-shrink:0;text-align:right;font-size:12px;padding-left:8px">' +
              entry.points +
              ' pts' +
              (entry.avgRank !== null ? ' (avg ' + entry.avgRank + ')' : '') +
              '</div>';
            html += '</div>';
          });
          html += '</div>';

          $s.bordaBodyText = $sce.trustAsHtml(html);
        })();

        // Build Borda teaser text
        var buildBordaTeaser = function () {
          if ($s.bordaActive) {
            if (isOwner) {
              return 'Currently showing Borda count results.';
            } else {
              return 'These results use the Borda counting method.';
            }
          } else {
            if (isOwner && $s.bordaResults && $s.bordaResults.winner) {
              var winnerName = truncateName($s.bordaResults.winner.name);
              return 'Under Borda count, <strong>' + _.escape(winnerName) + '</strong> would win.';
            }
            return null;
          }
        };
        var teaserText = buildBordaTeaser();
        $s.bordaTeaser = teaserText ? $sce.trustAsHtml(teaserText) : null;

        $s.voteCount = voteRows.length;
        $s._cachedMode = false;
        $s.final = true;

        if ($s._autoShowDetails) {
          $s.showText = true;
          $s._autoShowDetails = false;
          $timeout(function () {
            var el = document.getElementById('detailed-results');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          });
        }

        // Cache computed results for future visitors
        var quietMinutes = parseInt(ballot.minutesSinceUpdate) || 0;
        var votingClosed = voteCutoffDate && voteCutoffDate < now;
        if (shouldCacheResults({ voteCount: voteRows.length, votingClosed: !!votingClosed, quietMinutes: quietMinutes })) {
          var cachePayload = { key: key, result: null };
          if ($s.bordaActive) {
            cachePayload.result = {
              type: 'borda',
              voteCount: voteRows.length,
              elected: $s.bordaResults.tally.slice(0, $s.seats).map(function (e) {
                return { id: e.id, name: e.name, image: e.image || '' };
              }),
              seats: $s.seats,
              tally: $s.bordaResults.tally,
              cap: $s.bordaResults.cap,
              tieBreakApplied: $s.bordaResults.tieBreakApplied || false
            };
          } else {
            cachePayload.result = {
              type: 'rcv',
              voteCount: voteRows.length,
              elected: ($s.elected || []).map(function (e) {
                return { id: e.id, name: e.name, image: e.image || '' };
              }),
              seats: $s.seats
            };
          }
          $http.post('/api/save-cached-result.php', cachePayload);
        }
    };

    $s.openBordaModal = function () {
      $('#borda-modal').modal('show');
    };

    $s.openWithdrawModal = function () {
      $('#withdraw-modal').modal('show');
    };

    $s.onCountingMethodChange = function () {
      if ($s.ballot.bordaActive == '1') {
        $s.ballot.showGraph = true;
      }
    };

    $s.toggleBorda = function () {
      var newValue = $s.bordaActive ? 0 : 1;
      $s.bordaToggling = true;
      $http({
        method: 'POST',
        url: '/api/update-ballot.php',
        data: {
          id: $s.ballotId,
          name: $s.ballotName,
          positions: $s.seats,
          key: $s.shortcode,
          createdBy: $s.ballotCreatedBy,
          bordaActive: newValue
        }
      }).then(
        function () {
          $s.bordaActive = newValue === 1;
          // Rebuild teaser
          var teaserText;
          if ($s.bordaActive) {
            if ($s.user.id == $s.ballotCreatedBy || $s.user.clearance >= 1) {
              teaserText = 'Currently showing Borda count results.';
            } else {
              teaserText = 'These results use the Borda counting method.';
            }
          } else {
            if (
              ($s.user.id == $s.ballotCreatedBy || $s.user.clearance >= 1) &&
              $s.bordaResults &&
              $s.bordaResults.winner
            ) {
              var winnerName = truncateName($s.bordaResults.winner.name);
              teaserText =
                'Under Borda count, <strong>' + _.escape(winnerName) + '</strong> would win.';
            } else {
              teaserText = null;
            }
          }
          $s.bordaTeaser = teaserText ? $sce.trustAsHtml(teaserText) : null;
          $s.bordaToggling = false;
          $('#borda-modal').modal('hide');
        },
        function () {
          $s.bordaToggling = false;
        }
      );
    };

    $s.submitGroupAnswers = function () {
      // Type-aware validation (skip optional fields)
      var allAnswered = true;
      $s.groupFields.forEach(function (field) {
        if (field.required == 0 || field.required === false) return;
        var val = $s.groupAnswers[field.id];
        var type = field.type || 'select';
        if (type === 'select' && !val) {
          allAnswered = false;
        } else if (type === 'text' && (!val || !val.trim().length)) {
          allAnswered = false;
        }
      });
      if (!allAnswered) {
        $s.errors.groupAnswers = 'Please answer all questions before proceeding.';
        return;
      }
      $s.errors.groupAnswers = null;
      $s.groupAnswersSubmitted = true;
    };

    $s.exportCsv = function (ballot) {
      var key = ballot.key;
      $http.get('/api/get-votes.php?key=' + key + '&t=' + Date.now()).then(function (resp) {
        if (typeof resp.data === 'string') return;

        var voteRows = resp.data.votes;
        var entryList = resp.data.entries;
        var groupFields = resp.data.groupFields || [];

        // Build entry map
        var entryMap = {};
        entryList.forEach(function (e) {
          entryMap[e.entry_id] = e.name;
        });

        // Build option map for select/checkbox fields
        var optionMap = {};
        groupFields.forEach(function (field) {
          (field.options || []).forEach(function (opt) {
            optionMap[opt.id] = opt.label;
          });
        });

        // Determine max rank count
        var maxRanks = 0;
        voteRows.forEach(function (row) {
          var ids = JSON.parse(row.voteIds || '[]');
          if (ids.length > maxRanks) maxRanks = ids.length;
        });

        // CSV header
        var headers = ['Display Name', 'Date'];
        for (var r = 1; r <= maxRanks; r++) {
          headers.push('Rank ' + r);
        }
        groupFields.forEach(function (field) {
          headers.push(field.title ? displayTitle(field.title) : field.question_text);
        });

        // Escape CSV cell
        function esc(val) {
          val = String(val == null ? '' : val);
          if (val.indexOf(',') !== -1 || val.indexOf('"') !== -1 || val.indexOf('\n') !== -1) {
            return '"' + val.replace(/"/g, '""') + '"';
          }
          return val;
        }

        var lines = [headers.map(esc).join(',')];

        voteRows.forEach(function (row) {
          var cols = [row.name || '', row.date_created || ''];
          var ids = JSON.parse(row.voteIds || '[]');
          for (var i = 0; i < maxRanks; i++) {
            cols.push(ids[i] ? entryMap[ids[i]] || ids[i] : '');
          }
          // Group answers
          var answers = {};
          if (row.group_answers) {
            try {
              answers =
                typeof row.group_answers === 'string'
                  ? JSON.parse(row.group_answers)
                  : row.group_answers;
            } catch (e) {}
          }
          groupFields.forEach(function (field) {
            var val = answers[field.id];
            var type = field.type || 'select';
            if (type === 'text') {
              cols.push(val || '');
            } else if (type === 'checkbox') {
              cols.push(val ? 'true' : 'false');
            } else {
              cols.push(val ? optionMap[val] || val : '');
            }
          });
          lines.push(cols.map(esc).join(','));
        });

        var csv = lines.join('\n');
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = (ballot.name || 'ballot') + '.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    };

    $s.downloadVotesCSV = function () {
      var voteRows = window.rawVotes;
      if (!voteRows || !voteRows.length) return;

      var groupFields = $s.resultGroupFields || [];

      // Build option map for select/checkbox fields
      var optionMap = {};
      groupFields.forEach(function (field) {
        (field.options || []).forEach(function (opt) {
          optionMap[opt.id] = opt.label;
        });
      });

      // Determine max rank count
      var maxRanks = 0;
      voteRows.forEach(function (row) {
        var ids = JSON.parse(row.voteIds || '[]');
        if (ids.length > maxRanks) maxRanks = ids.length;
      });

      // CSV header
      var headers = ['Display Name', 'Date'];
      for (var r = 1; r <= maxRanks; r++) {
        headers.push('Rank ' + r);
      }
      groupFields.forEach(function (field) {
        headers.push(field.title ? displayTitle(field.title) : field.question_text);
      });

      function esc(val) {
        val = String(val == null ? '' : val);
        if (val.indexOf(',') !== -1 || val.indexOf('"') !== -1 || val.indexOf('\n') !== -1) {
          return '"' + val.replace(/"/g, '""') + '"';
        }
        return val;
      }

      var lines = [headers.map(esc).join(',')];

      voteRows.forEach(function (row) {
        var cols = [row.name || '', row.date_created || ''];
        var ids = JSON.parse(row.voteIds || '[]');
        for (var i = 0; i < maxRanks; i++) {
          var entry = ids[i] ? $s.entryMap[ids[i]] : null;
          cols.push(entry ? entry.name : (ids[i] || ''));
        }
        // Group answers
        var answers = {};
        if (row.group_answers) {
          try {
            answers =
              typeof row.group_answers === 'string'
                ? JSON.parse(row.group_answers)
                : row.group_answers;
          } catch (e) {}
        }
        groupFields.forEach(function (field) {
          var val = answers[field.id];
          var type = field.type || 'select';
          if (type === 'text') {
            cols.push(val || '');
          } else if (type === 'checkbox') {
            cols.push(val ? 'true' : 'false');
          } else {
            cols.push(val ? optionMap[val] || val : '');
          }
        });
        lines.push(cols.map(esc).join(','));
      });

      var csv = lines.join('\n');
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = ($s.ballotName || 'ballot') + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };

    $s.addCustomCandidate = function () {
      const customEntry = $s.ballot.customEntry;

      if (customEntry) {
        $http
          .get('/api/add-custom-entry.php?key=' + $s.ballot.key + '&entry=' + customEntry)
          .then(function (resp) {
            if (resp.data) {
              $s.candidates.push({
                id: resp.data[0].entry_id,
                name: customEntry,
                image: '',
                hyperlink: '',
                color: null
              });
            }
          });
      }

      $s.ballot.customEntry = '';
    };

    $s.removeCandidate = function (idx) {
      $s.candidates.splice(idx, 1);
    };

    $s.moveCandidate = function (idx, direction) {
      var result = moveCandidate($s.candidates, idx, direction);
      if (result) {
        $s.srAnnounce = result.name + ', now rank ' + (result.newIdx + 1) + ' of ' + $s.candidates.length;
      }
    };

    $s.resetCandidates = function () {
      $s.candidates = $s.ballot.orderedEntries
        ? $s.originalCandidates.slice()
        : _.shuffle($s.originalCandidates);
    };

    $s.onBubbleClick = function (candidateId, rank) {
      // Auto-deselect: remove this candidate from any other rank
      angular.forEach($s.gridSelections, function (id, r) {
        if (id === candidateId && parseInt(r) !== rank) {
          delete $s.gridSelections[r];
        }
      });
      // Rebuild summary (collapse gaps)
      $s.gridSummary = [];
      for (var r = 1; r <= $s.gridRanks.length; r++) {
        var id = $s.gridSelections[r];
        if (id) {
          var entry = $s.originalCandidates.find(function (c) { return c.id === id; });
          if (entry) $s.gridSummary.push(entry);
        }
      }
      // Update candidates array for submitVote()
      $s.candidates = $s.gridSummary.slice();
    };

    $s.submitVote = function () {
      if ($s.uniqueCode === trickVote) {
        $s.thanks = true;
        return;
      }
      $http({
        method: 'POST',
        url: '/api/vote.php',
        data: {
          vote: JSON.stringify(
            $s.candidates.map(function (cand) {
              return cand.name;
            })
          ),
          voteIds: JSON.stringify(
            $s.candidates.map(function (cand) {
              return cand.id;
            })
          ).replace(/"/g, ''),
          key: $s.ballot.key,
          id: $s.ballot.id,
          name: $s.ballot.requireSignIn ? $s.user.name : $s.ballot.voterName,
          fingerprint: $s.deviceFingerprint || '',
          userId: $s.user.id || '',
          group_answers:
            $s.ballot.allowGrouping && $s.groupAnswers ? JSON.stringify($s.groupAnswers) : null
        }
      }).success(function (resp) {
        if (resp && resp.errors && resp.errors.duplicate) {
          $s.deviceAlreadyVoted = true;
          return;
        }
        if (resp && resp.errors && resp.errors.code) {
          $s.errors.secureCode = resp.errors.code;
          $s.secureCodeValid = false;
          return;
        }
        if ($s.ballot.kickbackUrl) {
          window.location.href = $s.ballot.kickbackUrl;
          return;
        }
        $s.thanks = true;
        $s.voteReplaced = resp && resp.replaced;
        console.log(resp);
      });
    };

    $s.copyToClipboard = function (str) {
      const el = document.createElement('textarea');
      el.value = str;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    };

    $s.shortcode = getVoteParam();

    if ($s.shortcode) {
      if (canonicalResultsKey($loc.$$path) !== null) {
        $s.activeLink = 'results';
        $s.getResults();
      } else if (canonicalAccessibleKey($loc.$$path) !== null) {
        $s.activeLink = 'accessible-vote';
        $s.getCandidates();
      } else {
        $s.activeLink = 'vote';
        $s.getCandidates();
      }
    }
  }
]);

mainApp.factory('VoteFactory', [VoteFactory]);

/* Wink animation for can mascot */
document.addEventListener('DOMContentLoaded', function () {
  var winkEls = document.querySelectorAll('.wink-can');
  if (!winkEls.length) return;

  var isAnimating = false;
  var intervalId = null;

  function playWinkAll() {
    if (isAnimating) return;
    isAnimating = true;
    winkEls.forEach(function (el) {
      el.classList.add('winking');
    });
  }

  function resetInterval() {
    clearInterval(intervalId);
    intervalId = setInterval(playWinkAll, 15000);
  }

  winkEls.forEach(function (el) {
    el.addEventListener('animationend', function (e) {
      if (e.animationName.indexOf('wink-reverse') === 0) {
        winkEls.forEach(function (w) {
          w.classList.remove('winking');
        });
        isAnimating = false;
      }
    });

    el.addEventListener('mouseenter', function () {
      resetInterval();
      playWinkAll();
    });
  });

  resetInterval();
});
