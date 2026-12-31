import { getCookie, setCookie } from './utils/cookies.js';
import { trickVote } from './utils/helpers.js';
import { validatePassword } from './utils/password-policy.js';

var $s, $http, $loc, $timeout, resetNav;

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

export function initAuth(scope, http, loc, resetNavFn, timeout) {
  $s = scope;
  $http = http;
  $loc = loc;
  $timeout = timeout;
  resetNav = resetNavFn;

  // Read one-time social auth feedback cookies
  $s.socialError = consumeCookie('socialError');
  $s.socialSuccess = consumeCookie('socialSuccess');

  // Read MFA challenge cookies (set by social auth when MFA is required)
  var mfaChallengeToken = consumeCookie('mfaChallengeToken');
  var mfaChallengeUserId = consumeCookie('mfaChallengeUserId');
  if (mfaChallengeToken && mfaChallengeUserId) {
    $s.mfaChallenge = { token: mfaChallengeToken, userId: mfaChallengeUserId };
    $s.mfaCode = '';
    $s.mfaError = null;
  }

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
        $s.user.email = resp.data.data.email || $s.user.email;
        $s.user.providerIds = resp.data.data.providerIds || {};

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

  $s.unlinkSocial = function (provider) {
    if (!confirm('Unlink ' + provider + ' from your account?')) return;
    var providerId = ($s.user.providerIds && $s.user.providerIds[provider]) || '';
    $http({
      method: 'POST',
      url: '/api/unlink-social.php',
      data: { userId: $s.user.id, provider: provider, providerId: providerId }
    }).then(function (resp) {
      if (resp.data && resp.data.data && resp.data.data.success) {
        if (provider === 'Google') $s.user.hasGoogle = false;
        if (provider === 'GitHub') $s.user.hasGitHub = false;
        if (provider === 'Facebook') $s.user.hasFacebook = false;
        $s.profileFooter = null;
      }
    });
  };

  $s.scrollToSignInMethods = function () {
    var el = document.getElementById('sign-in-methods');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  $s.scrollToRecoveryEmail = function () {
    var el = document.getElementById('recovery-email');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    $s.editingEmail = true;
    $s.emailForm = { email: '' };
  };

  $s.setProfileFooter = function (section) {
    $s.profileFooter = $s.profileFooter === section ? null : section;
    if ($s.profileFooter) {
      $timeout(function () {
        var el = document.getElementById('profile-footer');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  // Fetch linked social providers only when visiting the profile page
  // (called from navigate() in main.js)

  /**
   * Set login cookies and navigate after successful authentication.
   * @param {object} userData  Raw user row (id, username, email, image, clearance, rcvisInfo)
   * @param {string} [nav]    Route to navigate to (e.g. 'profile')
   * @param {number} [cookieDays]  Cookie lifetime (undefined = session)
   */
  function loginAs(userData, nav, cookieDays) {
    var user = {
      id: userData.id,
      name: userData.username,
      email: userData.email,
      image: userData.image,
      clearance: userData.clearance || 0,
      rcvisInfo: userData.rcvisInfo ? JSON.parse(userData.rcvisInfo) : null
    };
    setCookie({ days: cookieDays, name: 'loginId', value: userData.id });
    setCookie({ days: cookieDays, name: 'loginName', value: userData.username });
    setCookie({ days: cookieDays, name: 'loginClearance', value: userData.clearance || 0 });
    setCookie({ name: 'loginProviderId', value: '', days: -1 });
    $s.updateUser(user, nav);
    return user;
  }

  $s.loginForm = function () {
    var payload = angular.copy($s.login);
    if (!$s.features.strictPasswords) {
      payload.password = (payload.password + 'My RCV salt').hashCode();
    }
    // else: send plaintext — server will bcrypt-verify or auto-migrate
    $http({
      method: 'POST',
      url: '/api/login.php',
      data: payload
    }).then(
      function (resp) {
        if (typeof resp.data === 'string') {
          $s.loginError = true;
          return;
        }

        // MFA challenge — password correct but need TOTP
        if (resp.data && resp.data.mfaRequired) {
          $s.mfaChallenge = {
            token: resp.data.challengeToken,
            userId: resp.data.userId
          };
          $s.mfaCode = '';
          $s.mfaError = null;
          return;
        }

        if (!resp.data || !resp.data[0]) {
          $s.loginError = true;
          return;
        }

        var userData = resp.data[0];
        var cookieDays = $s.login.remember ? 30 : undefined;

        // Check if password change is required
        if (userData.passwordExpired || userData.mustChangePassword) {
          $s.forcePasswordChange = true;
          $s.forcePasswordChangeUserId = userData.id;
          $s.forcePasswordChangeReason = userData.mustChangePassword
            ? 'You must change your password before continuing.'
            : 'Your password has expired. Please set a new password.';
          loginAs(userData, null, cookieDays);
          return;
        }

        if ($s.claimBallotAfterRegister) {
          var ballotId = $s.claimBallotAfterRegister;
          $s.claimBallotAfterRegister = null;
          var loggedInUser = loginAs(userData, null, cookieDays);
          $http
            .post('/api/claim-ballot.php', {
              ballotId: ballotId,
              userId: loggedInUser.id
            })
            .then(function () {
              $s.navigate('profile');
            });
        } else {
          loginAs(userData, 'profile', cookieDays);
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

    // Client-side policy check (strict mode)
    if ($s.features.strictPasswords && $s.newAccount.password) {
      var check = validatePassword($s.newAccount.password);
      if (!check.valid) {
        $s.registerPolicyErrors = check.checks.filter(function (c) { return !c.passed; });
        return;
      }
    }

    // Email required check
    if ($s.features.requireEmail && (!$s.newAccount.email || !$s.newAccount.email.trim())) {
      alert('Email address is required');
      return;
    }

    $http.get('/api/check-user.php?user=' + $s.newAccount.username).then(function (resp) {
      if (resp.data.length) {
        alert($s.newAccount.username + ' is already taken');
      } else {
        var payload = angular.copy($s.newAccount);
        if (!$s.features.strictPasswords) {
          // Legacy mode: hash on client
          payload.password = (payload.password + 'My RCV salt').hashCode();
        }
        // else: send plaintext — server bcrypts it
        $http({
          method: 'POST',
          url: '/api/add-user.php',
          data: payload,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        })
          .then(function (response) {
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
    } else if ($s.features.strictPasswords) {
      // Strict mode: send plaintext — server bcrypt-verifies
      confirmation = $s.deleteAccountConfirmation;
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

  // ── MFA verify (called from two-step login UI) ──
  $s.mfaVerify = function () {
    $s.mfaError = null;
    $http({
      method: 'POST',
      url: '/api/mfa-verify.php',
      data: {
        challengeToken: $s.mfaChallenge.token,
        code: $s.mfaCode,
        userId: $s.mfaChallenge.userId
      }
    }).then(
      function (resp) {
        if (resp.data && resp.data[0]) {
          $s.mfaChallenge = null;
          var cookieDays = $s.login && $s.login.remember ? 30 : undefined;
          loginAs(resp.data[0], 'profile', cookieDays);
        } else {
          $s.mfaError = (resp.data && resp.data.error) || 'Invalid code';
        }
      },
      function () {
        $s.mfaError = 'Verification failed. Please try again.';
      }
    );
  };

  // ── Change password ──
  $s.changePasswordForm = {};
  $s.changePasswordSubmit = function () {
    $s.changePasswordError = null;
    $s.changePasswordSuccess = false;

    var currentPw = $s.changePasswordForm.currentPassword;
    var newPw = $s.changePasswordForm.newPassword;
    var confirmPw = $s.changePasswordForm.confirmPassword;

    if (!currentPw || !newPw) {
      $s.changePasswordError = 'All fields are required';
      return;
    }
    if ($s.features.strictPasswords && newPw !== confirmPw) {
      $s.changePasswordError = 'New passwords do not match';
      return;
    }

    // Client-side policy check
    if ($s.features.strictPasswords) {
      var check = validatePassword(newPw);
      if (!check.valid) {
        $s.changePasswordError = check.checks.filter(function (c) { return !c.passed; })
          .map(function (c) { return c.label; }).join(', ');
        return;
      }
    }

    var payload = {
      userId: $s.user.id,
      currentPassword: $s.features.strictPasswords ? currentPw : (currentPw + 'My RCV salt').hashCode(),
      newPassword: newPw
    };

    $http({
      method: 'POST',
      url: '/api/change-password.php',
      data: payload
    }).then(
      function (resp) {
        if (resp.data && resp.data.data && resp.data.data.success) {
          $s.changePasswordSuccess = true;
          $s.changePasswordForm = {};
          $s.forcePasswordChange = false;
          if ($s.forcePasswordChangeUserId) {
            $s.forcePasswordChangeUserId = null;
            $s.navigate('profile');
          }
        } else {
          var errors = resp.data && resp.data.errors;
          $s.changePasswordError = (errors && (errors.currentPassword || errors.newPassword || errors.user)) || 'Password change failed';
        }
      },
      function () {
        $s.changePasswordError = 'An error occurred. Please try again.';
      }
    );
  };

  // ── Password policy check for registration (real-time) ──
  $s.checkPasswordPolicy = function () {
    if (!$s.features.strictPasswords) return;
    var pw = ($s.newAccount && $s.newAccount.password) || '';
    $s.passwordPolicyCheck = validatePassword(pw);
  };

  // ── MFA setup ──
  $s.mfaSetupStart = function () {
    $s.mfaSetupError = null;
    $s.mfaSetupLoading = true;
    $http({
      method: 'POST',
      url: '/api/mfa-setup.php',
      data: { userId: $s.user.id, action: 'generate' }
    }).then(
      function (resp) {
        $s.mfaSetupLoading = false;
        if (resp.data && resp.data.data) {
          $s.mfaSetupData = resp.data.data;
        } else {
          $s.mfaSetupError = 'Failed to generate MFA setup';
        }
      },
      function () {
        $s.mfaSetupLoading = false;
        $s.mfaSetupError = 'An error occurred';
      }
    );
  };

  $s.mfaSetupVerify = function () {
    $s.mfaSetupError = null;
    $http({
      method: 'POST',
      url: '/api/mfa-setup.php',
      data: {
        userId: $s.user.id,
        action: 'verify',
        secret: $s.mfaSetupData.secret,
        code: $s.mfaSetupCode
      }
    }).then(
      function (resp) {
        if (resp.data && resp.data.data && resp.data.data.success) {
          $s.user.totpEnabled = true;
          $s.mfaRecoveryCodes = resp.data.data.recoveryCodes;
          $s.mfaSetupData = null;
        } else {
          $s.mfaSetupError = (resp.data && resp.data.errors && resp.data.errors.code) || 'Invalid code';
        }
      },
      function () {
        $s.mfaSetupError = 'Verification failed';
      }
    );
  };

  $s.mfaDisable = function () {
    if (!confirm('Disable two-factor authentication?')) return;
    $http({
      method: 'POST',
      url: '/api/mfa-setup.php',
      data: { userId: $s.user.id, action: 'disable' }
    }).then(function (resp) {
      if (resp.data && resp.data.data && resp.data.data.success) {
        $s.user.totpEnabled = false;
        $s.mfaRecoveryCodes = null;
      }
    });
  };

  // ── Forgot password ──
  $s.forgotPasswordSubmit = function () {
    $s.forgotPasswordError = null;
    $s.forgotPasswordSuccess = false;
    if (!$s.forgotPasswordEmail) {
      $s.forgotPasswordError = 'Please enter your email address';
      return;
    }
    $http({
      method: 'POST',
      url: '/api/forgot-password.php',
      data: { email: $s.forgotPasswordEmail }
    }).then(
      function () {
        $s.forgotPasswordSuccess = true;
      },
      function () {
        $s.forgotPasswordError = 'An error occurred. Please try again.';
      }
    );
  };

  // ── Reset password (from emailed link) ──
  $s.resetPasswordSubmit = function () {
    $s.resetPasswordError = null;
    $s.resetPasswordSuccess = false;
    if ($s.resetPasswordForm.newPassword !== $s.resetPasswordForm.confirmPassword) {
      $s.resetPasswordError = 'Passwords do not match';
      return;
    }
    if ($s.features.strictPasswords) {
      var check = validatePassword($s.resetPasswordForm.newPassword);
      if (!check.valid) {
        $s.resetPasswordError = check.checks.filter(function (c) { return !c.passed; })
          .map(function (c) { return c.label; }).join(', ');
        return;
      }
    }
    $http({
      method: 'POST',
      url: '/api/reset-password.php',
      data: {
        token: $s.resetPasswordToken,
        newPassword: $s.resetPasswordForm.newPassword
      }
    }).then(
      function (resp) {
        if (resp.data && resp.data.data && resp.data.data.success) {
          $s.resetPasswordToken = null;
          if (resp.data.data.user) {
            loginAs(resp.data.data.user, 'profile');
          }
        } else {
          var errors = resp.data && resp.data.errors;
          $s.resetPasswordError = (errors && (errors.token || errors.newPassword)) || 'Reset failed';
        }
      },
      function () {
        $s.resetPasswordError = 'An error occurred. Please try again.';
      }
    );
  };

  // ── Update recovery email ──
  $s.updateEmail = function () {
    $s.updateEmailError = null;
    $s.updateEmailSuccess = false;
    var email = ($s.emailForm && $s.emailForm.email || '').trim();
    if (!email) {
      $s.updateEmailError = 'Email is required';
      return;
    }
    $http({
      method: 'POST',
      url: '/api/update-email.php',
      data: { userId: $s.user.id, email: email }
    }).then(
      function (resp) {
        if (resp.data && resp.data.data && resp.data.data.success) {
          $s.user.email = resp.data.data.email;
          $s.updateEmailSuccess = true;
          $s.editingEmail = false;
        } else {
          var errors = resp.data && resp.data.errors;
          $s.updateEmailError = (errors && (errors.email || errors.userId)) || 'Save failed';
        }
      },
      function () {
        $s.updateEmailError = 'An error occurred. Please try again.';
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

    // Fetch linked providers immediately so badges are ready
    if ($s.user.id) $s.fetchLinkedProviders();

    if (nav) {
      $s.navigate(nav);
    }
  };
}
