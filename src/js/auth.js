import { getCookie, setCookie } from './utils/cookies.js';
import { trickVote } from './utils/helpers.js';

var $s, $http, $loc, resetNav;

/**
 * Read and clear a one-time cookie (used for OAuth redirect messages).
 */
function consumeCookie(name) {
  var val = getCookie(name);
  if (val) {
    setCookie({ name: name, value: '', days: -1 });
    try { val = decodeURIComponent(val); } catch (e) {}
  }
  return val;
}

export function initAuth(scope, http, loc, resetNavFn) {
  $s = scope;
  $http = http;
  $loc = loc;
  resetNav = resetNavFn;

  // Read one-time social auth feedback cookies
  $s.socialError = consumeCookie('socialError');
  $s.socialSuccess = consumeCookie('socialSuccess');

  // Optimistically set linked flags from success cookie (before async fetch returns)
  if ($s.socialSuccess && $s.user) {
    if ($s.socialSuccess.indexOf('Google') !== -1) $s.user.hasGoogle = true;
    if ($s.socialSuccess.indexOf('GitHub') !== -1) $s.user.hasGitHub = true;
    if ($s.socialSuccess.indexOf('Facebook') !== -1) $s.user.hasFacebook = true;
    if ($s.user.id) localStorage.setItem('dismissedSocialSignIn_' + $s.user.id, '1');
  }

  // After page refresh, user is restored from cookies with only id/name.
  // Fetch rcvisInfo so graph features work without re-logging in.
  if ($s.user && $s.user.id && !$s.user.rcvisInfo) {
    $s.rcvisInfoReady = $http.get('/api/get-rcvis-info.php?userId=' + $s.user.id).then(function (resp) {
      if (resp.data && resp.data.data && resp.data.data.rcvisInfo) {
        $s.user.rcvisInfo = JSON.parse(resp.data.data.rcvisInfo);
      }
    });
  } else {
    // Already have rcvisInfo (fresh login) — resolve immediately
    $s.rcvisInfoReady = null;
  }

  $s.fetchLinkedProviders = function () {
    if (!$s.user || !$s.user.id) return;
    $http.get('/api/get-linked-providers.php?userId=' + $s.user.id + '&t=' + Date.now()).then(function (resp) {
      if (resp.data && resp.data.data) {
        var providers = resp.data.data.providers || [];
        $s.user.hasGoogle = $s.user.hasGoogle || providers.indexOf('Google') !== -1;
        $s.user.hasGitHub = $s.user.hasGitHub || providers.indexOf('GitHub') !== -1;
        $s.user.hasFacebook = $s.user.hasFacebook || providers.indexOf('Facebook') !== -1;
        $s.user.hasPassword = resp.data.data.hasPassword;

        // Auto-dismiss if they already have a social login linked
        if ($s.user.hasGoogle || $s.user.hasGitHub || $s.user.hasFacebook) {
          $s.dismissSocialLoginAlert();
        }
      }
    });
  };

  // Show "new feature" alert for social sign-in if not auto-dismissed (per-user)
  $s.showSocialLoginAlert = false;

  function socialAlertKey() {
    return 'dismissedSocialSignIn_' + ($s.user && $s.user.id);
  }

  $s.checkSocialLoginAlert = function () {
    if (localStorage.getItem(socialAlertKey())) return;
    if ($s.allBallots && $s.allBallots.length < 6) {
      localStorage.setItem(socialAlertKey(), '1');
      return;
    }
    $s.showSocialLoginAlert = true;
  };

  $s.dismissSocialLoginAlert = function () {
    $s.showSocialLoginAlert = false;
    localStorage.setItem(socialAlertKey(), '1');
  };

  $s.scrollToSignInMethods = function () {
    var el = document.getElementById('sign-in-methods');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  // Fetch linked social providers for the profile page
  if ($s.user && $s.user.id) {
    $s.fetchLinkedProviders();
  }

  $s.loginForm = function () {
    var payload = angular.copy($s.login);
    payload.password = (payload.password + 'My RCV salt').hashCode();
    $http({
      method: 'POST',
      url: '/api/login.php',
      data: payload
    }).then(
      function (resp) {
        if (typeof resp.data === 'string') {
          $s.loginError = true;
        } else {
          var loggedInUser = {
            id: resp.data[0].id,
            name: resp.data[0].username,
            email: resp.data[0].email,
            image: resp.data[0].image,
            clearance: resp.data[0].clearance || 0,
            rcvisInfo: resp.data[0].rcvisInfo ? JSON.parse(resp.data[0].rcvisInfo) : null
          };
          if ($s.claimBallotAfterRegister) {
            var ballotId = $s.claimBallotAfterRegister;
            $s.claimBallotAfterRegister = null;
            $http
              .post('/api/claim-ballot.php', {
                ballotId: ballotId,
                userId: loggedInUser.id
              })
              .then(function () {
                $s.updateUser(loggedInUser, 'profile');
              });
          } else {
            $s.updateUser(loggedInUser, 'profile');
          }
          var cookieDays = $s.login.remember ? 30 : undefined;
          setCookie({ days: cookieDays, name: 'loginId', value: resp.data[0].id });
          setCookie({ days: cookieDays, name: 'loginName', value: resp.data[0].username });
          setCookie({ days: cookieDays, name: 'loginClearance', value: resp.data[0].clearance || 0 });
          setCookie({ name: 'loginProviderId', value: '', days: -1 });
        }
      },
      function () {
        $s.loginError = true;
      }
    );
  };

  $s.createNewAccount = function () {
    if (!$s.newAccount.username || !$s.newAccount.username.trim()) {
      alert('Username is required');
      return;
    }
    $s.newAccount.username = $s.newAccount.username.trim();
    $http.get('/api/check-user.php?user=' + $s.newAccount.username).then(function (resp) {
      if (resp.data.length) {
        alert($s.newAccount.username + ' is already taken');
      } else {
        // Hash password on client (will be migrated to backend later)
        $s.newAccount.password = ($s.newAccount.password + 'My RCV salt').hashCode();
        // Don't send ID - server generates it
        $http({
          method: 'POST',
          url: '/api/add-user.php',
          data: $s.newAccount,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        })
          .then(function (response) {
            // Only log in user if registration succeeded
            if (response.data && response.data.id) {
              var newUser = {
                id: response.data.id,
                name: $s.newAccount.username
              };
              if ($s.claimBallotAfterRegister) {
                var ballotId = $s.claimBallotAfterRegister;
                $s.claimBallotAfterRegister = null;
                $http
                  .post('/api/claim-ballot.php', {
                    ballotId: ballotId,
                    userId: newUser.id
                  })
                  .then(function () {
                    $s.updateUser(newUser, 'profile');
                  });
              } else {
                $s.updateUser(newUser, 'create');
              }
            } else {
              alert('Registration failed: ' + (response.data.error || 'Unknown error'));
            }
          })
          .catch(function (error) {
            alert('Registration failed: ' + (error.statusText || 'Network error'));
          });
      }
    });
  };

  $s.signOut = function () {
    setCookie({ name: 'loginId', value: '', days: -1 });
    setCookie({ name: 'loginName', value: '', days: -1 });
    setCookie({ name: 'loginClearance', value: '', days: -1 });
    setCookie({ name: 'loginProviderId', value: '', days: -1 });
    $s.user = {};
    resetNav();
    $s.navigate('home');
  };

  $s.validateZip = function () {
    $s.shortcode = $loc.$$search.key;
    $s.errors.zipCode = null;
    $s.ballot.voterName = '';

    if ($s.zipCode.replaceAll(/\D/g, '').length !== 5) {
      $s.errors.zipCode = 'You must enter a valid 5-digit zip code';

      return;
    }

    if (!$s.uniqueCodeValid) {
      $s.validateCode();

      return;
    }

    if ($s.partyAffiliation) {
      $s.ballot.voterName =
        $s.uniqueCode.toLowerCase() + '-' + $s.zipCode + '-' + $s.partyAffiliation;
    }
  };

  $s.validateCode = function () {
    if ($s.uniqueCode.length !== 6) {
      $s.errors.uniqueCode = 'You must enter a valid unique code';

      return;
    }

    if ($s.uniqueCode == trickVote) {
      $s.uniqueCodeValid = true;

      return;
    }

    const t = Date.now();

    $http
      .get('/api/validate-voter-code.php?code=' + $s.uniqueCode.toLowerCase() + '&t=' + t)
      .then(function (resp) {
        if (resp.data.length) {
          $s.uniqueCodeValid = true;

          if ($s.partyAffiliation) {
            $s.validateZip();
          }
        } else {
          $s.errors.uniqueCode = 'You must enter a valid unique code';
        }
      });
  };

  $s.validateSecureCode = function () {
    $s.errors.secureCode = null;
    var raw = ($s.secure.voterCode || '').trim();
    var code = $s.ballot.externalVerifyUrl
      ? raw
      : raw.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i');

    if (!$s.ballot.externalVerifyUrl && code.length < 6) {
      $s.errors.secureCode = 'Please enter a 6-character code';
      return;
    }
    if ($s.ballot.externalVerifyUrl && code.length < 1) {
      $s.errors.secureCode = 'Please enter your code';
      return;
    }

    $http
      .get(
        '/api/validate-voter-code.php?code=' +
          code +
          '&ballotId=' +
          $s.ballot.id +
          '&t=' +
          Date.now()
      )
      .then(function (resp) {
        if (resp.data && resp.data.valid) {
          $s.secureCodeValid = true;
          $s.ballot.voterName = code;
        } else {
          $s.errors.secureCode = 'This code is not valid';
        }
      });
  };

  $s.showRcvisModal = function () {
    $s.rcvisModalError = null;
    $s.rcvisModalSuccess = false;
    $s.rcvisModalLoading = false;

    $s.rcvisKeyResult = null;
    $s.rcvisKeyChecking = false;

    var showWithInfo = function (info) {
      info = info || {};
      $s.rcvisForm = {
        apiKey: info.apiKey || '',
        minVotes: info.minVotes || 15,
        minMinutes: info.minMinutes || 120
      };
      $('#rcvis-modal').modal('show');
    };

    if ($s.user.rcvisInfo) {
      showWithInfo($s.user.rcvisInfo);
    } else {
      // After page refresh, rcvisInfo may not be loaded yet — fetch it
      $http.get('/api/get-rcvis-info.php?userId=' + $s.user.id).then(
        function (resp) {
          if (resp.data && resp.data.data && resp.data.data.rcvisInfo) {
            $s.user.rcvisInfo = JSON.parse(resp.data.data.rcvisInfo);
          }
          showWithInfo($s.user.rcvisInfo);
        },
        function () {
          showWithInfo(null);
        }
      );
    }
  };

  $s.checkRcvisKey = function () {
    $s.rcvisKeyResult = null;
    $s.rcvisKeyChecking = true;

    $http({
      method: 'POST',
      url: '/api/check-rcvis-key.php',
      data: { apiKey: $s.rcvisForm.apiKey }
    }).then(
      function (resp) {
        $s.rcvisKeyChecking = false;
        if (resp.data && resp.data.data) {
          $s.rcvisKeyResult = resp.data.data.valid ? 'valid' : 'invalid';
        } else {
          $s.rcvisKeyResult = 'invalid';
        }
      },
      function () {
        $s.rcvisKeyChecking = false;
        $s.rcvisKeyResult = 'invalid';
      }
    );
  };

  $s.saveRcvisInfo = function () {
    $s.rcvisModalError = null;
    $s.rcvisModalSuccess = false;
    $s.rcvisModalLoading = true;

    var rcvisInfo = JSON.stringify({
      apiKey: $s.rcvisForm.apiKey,
      minVotes: $s.rcvisForm.minVotes || 15,
      minMinutes: $s.rcvisForm.minMinutes || 120
    });

    $http({
      method: 'POST',
      url: '/api/update-rcvis-info.php',
      data: {
        userId: $s.user.id,
        rcvisInfo: rcvisInfo
      }
    }).then(
      function (resp) {
        $s.rcvisModalLoading = false;
        if (resp.data && resp.data.data && resp.data.data.success) {
          $s.user.rcvisInfo = JSON.parse(rcvisInfo);
          $s.rcvisModalSuccess = true;
        } else {
          $s.rcvisModalError = (resp.data && resp.data.errors && (resp.data.errors.rcvisInfo || resp.data.errors.userId)) || 'Save failed.';
        }
      },
      function () {
        $s.rcvisModalLoading = false;
        $s.rcvisModalError = 'An error occurred. Please try again.';
      }
    );
  };

  $s.showDeleteAccount = function () {
    $s.deleteAccountConfirmation = '';
    $s.deleteAccountError = null;
    $s.deleteAccountLoading = false;
    // Auto-detect OAuth mode: if user has no password, default to OAuth mode
    $s.deleteAccountOAuthMode = !$s.user.hasPassword;
    $('#delete-account-modal').modal('show');
  };

  $s.deleteAccountSubmit = function () {
    if ($s.deleteAccountOAuthMode && $s.deleteAccountConfirmation !== 'DELETE') {
      $s.deleteAccountError = 'Please type DELETE to confirm.';
      return;
    }

    $s.deleteAccountLoading = true;
    $s.deleteAccountError = null;

    var confirmation;
    if ($s.deleteAccountOAuthMode) {
      // OAuth user: send userId as confirmation (server expects this)
      confirmation = String($s.user.id);
    } else {
      confirmation = ($s.deleteAccountConfirmation + 'My RCV salt').hashCode();
    }

    $http({
      method: 'POST',
      url: '/api/delete-users.php',
      data: {
        userId: $s.user.id,
        confirmation: String(confirmation)
      }
    }).then(
      function (resp) {
        if (resp.data && resp.data.data && resp.data.data.success) {
          $('#delete-account-modal').modal('hide');
          $s.signOut();
        } else {
          $s.deleteAccountLoading = false;
          var errors = resp.data && resp.data.errors;
          $s.deleteAccountError = (errors && (errors.confirmation || errors.user)) || 'Deletion failed';
        }
      },
      function () {
        $s.deleteAccountLoading = false;
        $s.deleteAccountError = 'An error occurred. Please try again.';
      }
    );
  };

  $s.updateUser = function (user, nav) {
    $s.user = user;
    $s.user.username = $s.user.username || $s.user.name;
    resetNav(true);

    // Cookie-restored sessions only have id/name — fetch rcvisInfo
    if ($s.user.id && !$s.user.rcvisInfo) {
      $s.rcvisInfoReady = $http.get('/api/get-rcvis-info.php?userId=' + $s.user.id).then(function (resp) {
        if (resp.data && resp.data.data && resp.data.data.rcvisInfo) {
          $s.user.rcvisInfo = JSON.parse(resp.data.data.rcvisInfo);
        }
      });
    }

    // Fetch linked providers for profile page
    $s.fetchLinkedProviders();

    if (nav) {
      $s.navigate(nav);
    } else {
      $http({
        method: 'POST',
        url: '/api/add-user.php',
        data: $s.user,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });
    }
  };
}
