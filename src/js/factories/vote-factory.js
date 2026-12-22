import { jsUcfirst, dataFromObj } from '../utils/helpers.js';

var $s = null;
export function initScope(scope) {
  $s = scope;
}

export default function VoteFactory() {
  'use strict';

  return {
    wincount: 0,
    roundnum: 0,
    elected: [],

    runTheCode: function (loggedIn) {
      const contest = $s.ballotName;
      this.bottomsUp = $s.bottomsUp && this.seats > 1;
      if (this.bottomsUp) {
        this.firstQuotaBottomsUp();
      } else {
        this.firstQuota();
      }
      this.outputstring = this.createHeader();
      this.wincount = 0;
      this.roundnum = 0;
      this.elected = [];
      this.eliminatedIds = {};
      this.shownElimText = false;
      this.renewTally = {};
      this.jsonObj = {
        config: {
          contest,
          date: $s.rightNow.format('YYYY-MM-DD'),
          jurisdiction: 'https://RankedChoices.com',
          office: 'Assorted',
          threshold: this.quota
        },
        results: []
      };
      if (this.bottomsUp) {
        this.runBottomsUp(loggedIn);
      } else {
        this.anotherRound(loggedIn);
      }
    },

    // Iterative bottoms-up election to avoid stack overflow with many candidates
    runBottomsUp: function (loggedIn) {
      while (this.wincount < this.seats) {
        var model = this;
        var remaining = this.ids.filter(function (id) {
          return !model.eliminatedIds[id];
        });
        var seatsNeeded = this.seats - this.wincount;

        if (remaining.length <= seatsNeeded) {
          // Elect all remaining candidates
          remaining.forEach(function (id) {
            var entry = $s.entryMap[id] || {};
            var name = entry.name || String(id);
            model.elected[model.wincount++] = {
              id: id,
              name: name,
              image: entry.image || ''
            };
            model.outputstring +=
              '<br><span class="elected">' + _.escape(name) + '</span> is elected.';
          });
          break;
        }

        // Run a round
        var newRoundNum = ++this.roundnum;
        this.jsonObj.results.push({
          round: newRoundNum,
          tally: this.initTally(),
          tallyResults: [{}]
        });

        if (this.votes.length < 100 || loggedIn) {
          this.outputstring +=
            '</p><table class="table"><thead>Round ' + newRoundNum + ' votes</thead>';
          this.displayVotes(loggedIn);
        } else {
          this.outputstring += '</p><hr>Round ' + newRoundNum + ' Summary<hr>';
        }

        // Count votes
        this.votenum = _.range(0, this.ids.length, 0);
        var displaySet = [];
        _.each(this.votes, function (vote, idx) {
          var choice = model.ids.indexOf(vote[0]);
          if (choice !== -1) {
            model.votenum[choice] += model.voteweight[idx];
          }
        });

        _.each(this.ids, function (id, idx) {
          var name = $s.entryMap[id] ? $s.entryMap[id].name : String(id);
          displaySet.push({ id: id, name: name, vote: _.round(model.votenum[idx], 4) });
        });

        _.sortBy(displaySet, 'vote')
          .reverse()
          .forEach(function (cand) {
            if (cand.vote > 0) {
              model.jsonObj.results[model.roundnum - 1].tally[cand.name] = cand.vote + '';
            }
            if (!model.eliminatedIds[cand.id]) {
              model.outputstring += _.escape(cand.name) + ' = ' + cand.vote + '<br>';
            }
          });

        // Find the candidate with fewest votes above 0 (excluding eliminated)
        var minVotes = Infinity;
        var minCount = 0;
        for (var i = 0; i < this.ids.length; i++) {
          if (this.eliminatedIds[this.ids[i]]) continue;
          if (this.votenum[i] <= 0) continue;
          if (this.votenum[i] < minVotes) {
            minVotes = this.votenum[i];
            minCount = 1;
          } else if (this.votenum[i] === minVotes) {
            minCount++;
          }
        }

        // Find which candidate to eliminate
        var chosen = -1;
        if (minCount > 1) {
          // Tie-break
          this.outputstring +=
            '<br>Fewest votes won by a candidate = ' + _.round(minVotes, 4) + '.';
          this.outputstring +=
            '<br>Number of candidates with the fewest votes = ' + minCount + '.';
          chosen =
            this.tieBreak == 'random'
              ? this.breakTieRandom(minVotes)
              : this.breakTieWeighted(minVotes, 'loser');
          var tieEntry = $s.entryMap[this.ids[chosen]] || {};
          var tieName = tieEntry.name || String(this.ids[chosen]);
          this.outputstring +=
            '<br>' +
            jsUcfirst(this.tieBreak) +
            ' tiebreaker loser is <span class="eliminated">' +
            _.escape(tieName) +
            '</span>.';
        } else if (minVotes < Infinity) {
          this.outputstring +=
            '<br>Fewest votes won by a candidate = ' + _.round(minVotes, 4) + '.';
          for (var j = 0; j < this.ids.length; j++) {
            if (!this.eliminatedIds[this.ids[j]] && this.votenum[j] === minVotes) {
              chosen = j;
              break;
            }
          }
        }

        // Eliminate the lowest non-zero candidate plus all zero-vote candidates in this round
        var chosenId = chosen !== -1 ? this.ids[chosen] : null;
        var chosenEntry = chosenId ? ($s.entryMap[chosenId] || {}) : {};
        var chosenName = chosenId ? (chosenEntry.name || String(chosenId)) : null;

        if (chosenName) {
          this.jsonObj.results[this.roundnum - 1].tallyResults[0].eliminated = chosenName;
        }

        // Collect zero-vote non-eliminated candidates
        var zeroVoteCandidates = [];
        for (var z = this.ids.length - 1; z >= 0; z--) {
          if (z === chosen) continue;
          if (this.eliminatedIds[this.ids[z]]) continue;
          if (this.votenum[z] === 0) {
            zeroVoteCandidates.push(z);
          }
        }

        // Eliminate zero-vote candidates first
        for (var zi = 0; zi < zeroVoteCandidates.length; zi++) {
          this.removeChosen(zeroVoteCandidates[zi], 'eliminated');
        }

        // Then eliminate the lowest non-zero candidate
        if (chosen !== -1) {
          var elimText = 'is eliminated';
          if (!this.shownElimText) {
            elimText += '. If other candidates have no votes, they will also be eliminated';
            this.shownElimText = true;
          }
          this.outputstring +=
            '<br><span class="eliminated">' +
            _.escape(chosenName) +
            '</span> ' + elimText;
          this.removeChosen(chosen, 'eliminated');
        }
      }

      // Add a final round tally so RCVis can see where eliminated votes transferred
      if (this.jsonObj.results.length > 0) {
        var lastResult = this.jsonObj.results[this.jsonObj.results.length - 1];
        if (lastResult.tallyResults[0].eliminated) {
          var finalRoundNum = ++this.roundnum;
          var finalTallyResults = [];
          this.jsonObj.results.push({
            round: finalRoundNum,
            tally: this.initTally(),
            tallyResults: finalTallyResults
          });
          // Count final votes for remaining candidates
          this.votenum = _.range(0, this.ids.length, 0);
          var fm = this;
          _.each(this.votes, function (vote, idx) {
            var choice = fm.ids.indexOf(vote[0]);
            if (choice !== -1) {
              fm.votenum[choice] += fm.voteweight[idx];
            }
          });
          _.each(this.ids, function (id, idx) {
            if (!fm.eliminatedIds[id] && fm.votenum[idx] > 0) {
              var name = $s.entryMap[id] ? $s.entryMap[id].name : String(id);
              fm.jsonObj.results[fm.roundnum - 1].tally[name] = fm.votenum[idx] + '';
              finalTallyResults.push({ elected: name });
            }
          });
        }
      }

      this.finishElection();
    },

    firstQuota: function () {
      const maxSeats = Math.min(this.seats, $s.ids.length);
      this.seats = maxSeats;

      this.quota = _.round(this.votes.length / (this.seats + 1), 2);

      this.voteweight = _.range(1, this.votes.length + 1, 0);
    },

    firstQuotaBottomsUp: function () {
      const maxSeats = Math.min(this.seats, $s.ids.length);
      this.seats = maxSeats;
      this.quota = 0;
      this.voteweight = _.range(1, this.votes.length + 1, 0);
    },

    renewQuota: function () {
      const voteValue = this.voteweight.reduce((v, t) => v + t, 0);
      const remainingSeats = this.seats - this.wincount;

      this.quota = _.round(voteValue / (remainingSeats + 1), 2);
    },

    getVoterName: function (idx) {
      return this.voterNames[idx] || 'Vote ' + (idx + 1);
    },

    getVoterId: function (idx) {
      return this.voterIds[idx] || 0;
    },

    displayVotes: function (loggedIn) {
      var model = this;
      var displayItem = function (item) {
        if (typeof item === 'object' && item.decoration) {
          var dName = $s.entryMap[item.id] ? $s.entryMap[item.id].name : item.id;
          return (
            '<span class="' +
            item.className +
            '">' +
            _.escape(dName) +
            '</span>'
          );
        }
        var rawName = $s.entryMap[item] ? $s.entryMap[item].name : item;
        return _.escape(rawName);
      };
      this.outputstring += '<tbody>';
      _.each(this.votes, function (vote, idx) {
        var dName = model.getVoterName(idx);
        model.outputstring += '<tr>';

        // Fixed left: vote label + first choice
        model.outputstring += '<th class="vote-pin-left">';
        if (loggedIn && !$s.ballotIsSecure) {
          model.outputstring +=
            '<span class="delete-vote-btn" data-delete-vote=' +
            $s.voterIds[idx] +
            '>&times;</span>';
        }
        if ($s.ballotIsSecure) {
          model.outputstring += '<span class="voter-code">' + dName + '</span>:</th>';
        } else {
          model.outputstring += dName + ':</th>';
        }
        model.outputstring +=
          '<td class="vote-pin-first"><span class="next-vote">' +
          (vote[0] ? displayItem(vote[0]) : '') +
          '</span></td>';

        // Scrollable middle choices
        model.outputstring += '<td class="vote-mid-cell"><div class="vote-mid-scroll">';
        for (var i = 1; i < vote.length; i++) {
          if (i > 1) model.outputstring += '<span class="vote-mid-sep">|</span>';
          model.outputstring += '<span class="vote-mid-item">' + displayItem(vote[i]) + '</span>';
        }
        model.outputstring += '</div></td>';

        // Fixed right: vote-value (multi-seat STV only)
        if (model.seats > 1 && !model.bottomsUp) {
          model.outputstring +=
            '<td class="vote-pin-right">vote-value = ' +
            _.round(model.voteweight[idx], 4) +
            '</td>';
        }
        model.outputstring += '</tr>';
      });
      this.outputstring += '</tbody></table>';
    },

    createHeader: function () {
      if (this.seats > 1 && !this.bottomsUp) {
        return (
          '<strong>Candidates: ' +
          this.ids.length +
          ' | Seats: ' +
          this.seats +
          ' | Votes: ' +
          this.votes.length +
          ' | Quota: ' +
          this.quota +
          '</strong><br>'
        );
      } else if (this.seats > 1) {
        return (
          '<strong>Candidates: ' +
          this.ids.length +
          ' | Seats: ' +
          this.seats +
          ' | Votes: ' +
          this.votes.length +
          ' | Method: Bottoms-Up</strong><br>'
        );
      } else {
        return (
          '<strong>Candidates: ' +
          this.ids.length +
          ' | Votes: ' +
          this.votes.length +
          '</strong><br>'
        );
      }
    },

    // Check for 'end' conditions otherwise count votes again
    anotherRound: function (loggedIn) {
      if (this.wincount == this.seats) {
        this.finishElection();
      } else {
        this.renewQuota();
        var newRoundNum = ++this.roundnum;
        this.jsonObj.results.push({
          round: newRoundNum,
          tally: this.initTally(),
          tallyResults: [{}]
        });

        if (this.votes.length < 100 || loggedIn) {
          this.outputstring +=
            '</p><table class="table"><thead>Round ' + newRoundNum + ' votes</thead>';
          this.displayVotes(loggedIn);
        } else {
          this.outputstring += '</p><hr>Round ' + newRoundNum + ' Summary<hr>';
        }
        this.countVotes();
      }
    },

    initTally: function () {
      return JSON.parse(JSON.stringify(this.renewTally));
    },

    countVotes: function () {
      var quotacount = 0;
      var model = this;
      var displaySet = [];
      this.votenum = _.range(0, this.ids.length, 0);

      _.each(this.votes, function (vote, idx) {
        var choice = model.ids.indexOf(vote[0]);

        if (choice !== -1) {
          model.votenum[choice] += model.voteweight[idx];
        }
      });

      _.each(this.ids, function (id, idx) {
        var name = $s.entryMap[id] ? $s.entryMap[id].name : String(id);
        displaySet.push({
          id: id,
          name: name,
          vote: _.round(model.votenum[idx], 4)
        });

        if (model.votenum[idx] > model.quota) {
          quotacount++;
        }
      });

      _.sortBy(displaySet, 'vote')
        .reverse()
        .forEach(function (cand) {
          if (cand.vote > 0) {
            model.jsonObj.results[model.roundnum - 1].tally[cand.name] = cand.vote + '';
          }
          if (!model.eliminatedIds[cand.id]) {
            model.outputstring += _.escape(cand.name) + ' = ' + cand.vote + '<br>';
          }
        });

      // only one candidate left, they automatically win
      var votesLeft = _.without(this.votenum, 0);
      if (votesLeft.length == 1) {
        this.quota = Math.min(this.quota, votesLeft[0]);
        quotacount++;
      }

      this.buildDataForOutcome(quotacount);
    },

    buildDataForOutcome: function (data) {
      if (data) {
        data = {
          math: 'max',
          class: 'elected',
          elect: true,
          text: {
            count: 'Most votes currently held',
            total: 'greatest number of',
            tie: 'says the first surplus to be re-allocated',
            result:
              'has exceeded the quota and is elected. If there are seats remaining to be filled, the surplus will now be reallocated'
          }
        };
      } else {
        var elimResult = 'is eliminated';
        if (!this.shownElimText) {
          elimResult += '. If other candidates have no votes, they will also be eliminated';
          this.shownElimText = true;
        }
        data = {
          math: 'min',
          class: 'eliminated',
          text: {
            count: 'Fewest votes won',
            total: 'fewest',
            tie: 'loser',
            result: elimResult
          }
        };
      }

      this.determineOutcome(data);
    },

    // Show results for either winning candidate or losing candidate.
    determineOutcome: function (data) {
      // TODO: Eliminate every candidate with zero votes in the first round in which a candidate is eliminated.
      // apex = votes needed to either be elected or be eliminated
      var apex = this.votenum.reduce(function (prev, current) {
        return current ? Math[data.math](prev, current) : prev;
      }, this.quota);
      var count = this.votenum.filter(function (num) {
        return num == apex;
      }).length;
      var chosen = this.votenum.indexOf(apex);
      var chosenEntry = $s.entryMap[this.ids[chosen]] || {};
      var chosenName = chosenEntry.name || String(this.ids[chosen]);

      this.outputstring +=
        '<br>' + data.text.count + ' by a candidate = ' + _.round(apex, 4) + '.';
      this.outputstring +=
        '<br>Number of candidates with the ' + data.text.total + ' votes = ' + count + '.';

      if (count > 1) {
        chosen =
          this.tieBreak == 'random'
            ? this.breakTieRandom(apex)
            : this.breakTieWeighted(apex, data.text.tie);
        chosenEntry = $s.entryMap[this.ids[chosen]] || {};
        chosenName = chosenEntry.name || String(this.ids[chosen]);
        this.outputstring +=
          '<br>' +
          jsUcfirst(this.tieBreak) +
          ' tiebreaker ' +
          data.text.tie +
          ' is <span class="' +
          data.class +
          '">' +
          _.escape(chosenName) +
          '</span>.';
      }

      if (data.class == 'eliminated') {
        this.jsonObj.results[this.roundnum - 1].tallyResults[0].eliminated = chosenName;
        this.votenum.reverse().forEach((vote, index) => {
          if (vote == 0) {
            var trueIndex = this.votenum.length - 1 - index;
            this.removeChosen(trueIndex, data.class);
          }
        });
      } else {
        this.jsonObj.results[this.roundnum - 1].tallyResults[0].elected = chosenName;
      }

      this.outputstring +=
        '<br><span class="' +
        data.class +
        '">' +
        _.escape(chosenName) +
        '</span> ' +
        data.text.result +
        '.';
      this.removeChosen(chosen, data.class, data.elect, true);
    },

    // remove either the elected or eliminated candidates from votes
    removeChosen: function (chosen, className, elect, newRound) {
      var chosenId = this.ids[chosen];
      var chosenEntry = $s.entryMap[chosenId] || {};
      var chosenName = chosenEntry.name || String(chosenId);
      if (elect) {
        this.elected[this.wincount++] = {
          id: chosenId,
          name: chosenName,
          image: chosenEntry.image || ''
        };
        this.renewTally[chosenName] = this.quota;
      } else {
        this.eliminatedIds[chosenId] = true;
      }
      var model = this;
      _.each(this.votes, function (vote, index) {
        var found = vote.indexOf(chosenId);

        if (found !== -1) {
          if (found === 0) {
            if (elect) {
              model.voteweight[index] *= 1 - model.quota / model.votenum[chosen];
            }
            vote.push({ decoration: true, id: chosenId, className: className });
          }
          vote.splice(found, 1);
        }
      });
      _.each(this.mutableVotes, function (vote, index) {
        var found = vote.indexOf(chosenId);

        if (found !== -1) {
          vote.splice(found, 1);
        }

        if (!vote.length) {
          model.voteweight[index] = 0;
        }
      });
      if (newRound) {
        this.anotherRound();
      }
    },

    // Analyses which candidates are marginally stronger for the purpose of breaking ties
    breakTieWeighted: function (value, tieText) {
      var isLoser = tieText == 'loser';
      var model = this;
      var tieArray = [];
      var i;
      // length of longest vote array
      var voteSize = this.votes.reduce(function (voteSize, vote) {
        return Math.max(voteSize, vote.length);
      }, 0);
      var calculateValue = function (voteArr, idx) {
        var item = voteArr[i];
        if (typeof item === 'object') return;
        var tie = _.find(tieArray, { id: item });

        if (tie) {
          // 2nd place votes are exponentially greater than 3rd place votes etc.
          tie.value += model.voteweight[idx] / Math.pow(10, i);
        }
      };
      // populate tieArray only with tie breakers
      this.votenum.map(function (val, idx) {
        if (val == value) {
          tieArray.push({
            index: idx,
            id: model.ids[idx],
            value: 0
          });
        }
      });

      for (i = 1; i < voteSize; i++) {
        this.votes.map(calculateValue);
      }
      // sort by ascending vote value
      tieArray.sort(function (a, b) {
        if (isLoser) {
          return a.value - b.value;
        } else {
          return b.value - a.value;
        }
      });

      return tieArray[0].index;
    },

    // Deterministic tiebreak using ballot key + candidate id as stable seed
    breakTieRandom: function (value) {
      var model = this;
      var ballotKey = $s.shortcode || '';
      var tieArray = [];
      var randomize = function (candidateId) {
        var str = '' + (candidateId % 1000) + ballotKey + model.roundnum;
        var hash = 5381;
        for (var i = 0; i < str.length; i++) {
          hash = ((hash << 5) + hash) + str.charCodeAt(i);
          hash = hash & hash;
        }
        return Math.abs(hash);
      };
      // populate tieArray only with tie breakers
      this.votenum.map(function (val, idx) {
        if (val == value) {
          tieArray.push({
            index: idx,
            rand: randomize(model.ids[idx])
          });
        }
      });

      // sort by descending random value
      tieArray.sort(function (a, b) {
        return b.rand - a.rand;
      });

      return tieArray[0].index;
    },

    // Finish election and announce the winner(s).
    finishElection: function () {
      var model = this;
      var single = this.elected.length === 1;
      this.outputstring += '<p><b>The election is complete and the elected candidate' + (single ? ' is' : 's are');
      _.each(this.elected, function (winner) {
        model.outputstring += ' (' + _.escape(winner.name) + ')';
      });
      this.outputstring += '.</b></p>';

      if ($s.patchRcvis) {
        const objectMap = (obj, fn) =>
          Object.fromEntries(Object.entries(obj).map(([k, v], i) => [k, fn(v, k, i)]));
        for (var i = 0; i < this.jsonObj.results.length; i++) {
          var nextResults = this.jsonObj.results[i + 1];

          if (nextResults) {
            this.jsonObj.results[i].tallyResults[0].transfers = objectMap(
              nextResults.tally,
              (value, key) => {
                const newVotes = Number(value);
                const oldVotes = Number(this.jsonObj.results[i].tally[key]);

                if (!oldVotes) {
                  for (var j = 0; j <= i; j++) {
                    this.jsonObj.results[j].tally[key] = '0';
                  }

                  return newVotes + '';
                }

                const diff = newVotes - oldVotes;

                return diff + '';
              }
            );
          }
        }
        this.jsonObj.config.threshold = this.quota || _.round(this.votes.length / (this.seats + 1), 2);
        if ($s.rcvisId && $s.rcvisSlug) {
          $.ajax({
            url: '/api/rcvis_patch.php?t=451&id=' + $s.rcvisId,
            type: 'POST',
            data: dataFromObj(this.jsonObj),
            cache: false,
            processData: false,
            contentType: false,
            success: function (data, textStatus, jqXHR) {
              $s.graphUpdating = false;
              $s.rcvisError = null;
              if (typeof data.error === 'undefined') {
                $s.displayRcvisIframe();
              } else {
                $s.rcvisError = data.error;
                $s.$apply();
              }
            },
            error: function (jqXHR) {
              $s.graphUpdating = false;
              var msg = 'Failed to update graph.';
              try {
                var resp = JSON.parse(jqXHR.responseText);
                if (resp.error) msg = resp.error;
              } catch (e) {}
              $s.rcvisError = msg;
              $s.$apply();
            }
          });
        } else {
          $.ajax({
            url: '/api/rcvis_new.php?id=' + $s.ballotId,
            type: 'POST',
            data: dataFromObj(this.jsonObj),
            cache: false,
            processData: false,
            contentType: false,
            success: function (data, textStatus, jqXHR) {
              $s.graphUpdating = false;
              $s.rcvisError = null;
              if (typeof data.error === 'undefined') {
                const lessOne = data.length - 1;
                const finalChar = data.charAt(lessOne);
                const jsonStr = finalChar === '}' ? data : data.substr(0, lessOne);
                let respObj;

                try {
                  respObj = JSON.parse(jsonStr);
                } catch (e) {
                  return;
                }

                if (!respObj.id || !respObj.slug) return;

                $s.rcvisId = respObj.id;
                $s.rcvisSlug = respObj.slug;
                $s.displayRcvisIframe();

                $.get(
                  '/api/rcvis_slug.php?key=' +
                    $s.shortcode +
                    '&slug=' +
                    $s.rcvisSlug +
                    '&id=' +
                    $s.rcvisId
                );
              } else {
                console.warn('RCVis: failed to create visualization');
              }
            },
            error: function (jqXHR) {
              $s.graphUpdating = false;
              var msg = 'Failed to generate graph.';
              try {
                var resp = JSON.parse(jqXHR.responseText);
                if (resp.error) msg = resp.error;
              } catch (e) {}
              $s.rcvisError = msg;
              $s.$apply();
            }
          });
        }
      }
    }
  };
}
