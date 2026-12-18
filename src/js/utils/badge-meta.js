var BADGE_META = {
  // Tier 1: Ballot badges (one per qualifying ballot)
  qualified: {
    name: 'First Host',
    icon: 'fa-home',
    perBallot: true,
    desc: 'At least 5 unique voters',
    color: '#4a90d9'
  },
  packed_house: {
    name: 'Packed House',
    icon: 'fa-users',
    perBallot: true,
    desc: 'At least 50 votes on a ballot',
    color: '#e67e22'
  },
  full_house: {
    name: 'Full House',
    icon: 'fa-building',
    perBallot: true,
    desc: 'At least 100 votes on a ballot', // 30 characters before wrap
    color: '#e74c3c'
  },
  crowd_favorite: {
    name: 'Crowd Favorite',
    icon: 'fa-star',
    perBallot: true,
    desc: 'At least 250 votes on a ballot',
    color: '#f1c40f'
  },
  locksmith: {
    name: 'Locksmith',
    icon: 'fa-lock',
    perBallot: true,
    desc: 'Secure ballot with voter codes',
    color: '#7f8c8d'
  },
  multi_seat: {
    name: 'Multi-Seat',
    icon: 'fa-th-large',
    perBallot: true,
    desc: 'Election with multiple seats',
    color: '#8e44ad'
  },
  borda_explorer: {
    name: 'Borda Explorer',
    icon: 'fa-bar-chart',
    perBallot: true,
    desc: 'Enabled Borda on a ballot',
    color: '#d4a017'
  },
  bottoms_up: {
    name: 'Bottoms Up',
    icon: 'fa-beer',
    perBallot: true,
    desc: 'Used Bottoms-Up method',
    color: '#6a1b9a'
  },
  graph_enthusiast: {
    name: 'Graph Enthusiast',
    icon: 'fa-line-chart',
    perBallot: true,
    desc: 'Graph the results',
    color: '#2bc05a'
  },
  timekeeper: {
    name: 'Timekeeper',
    icon: 'fa-clock-o',
    perBallot: true,
    desc: 'Cutoff the vote',
    color: '#d35400'
  },
  prompt_master: {
    name: 'Prompt Master',
    icon: 'fa-comments',
    perBallot: true,
    desc: 'Asked voter group questions',
    color: '#1abc9c'
  },
  open_door: {
    name: 'Open Door',
    icon: 'fa-sign-in',
    perBallot: true,
    desc: 'Allowed write-in candidates',
    color: '#27ae60'
  },
  incognito: {
    name: 'Incognito',
    icon: 'fa-user-secret',
    perBallot: true,
    desc: 'Ran an anonymous ballot',
    color: '#34495e'
  },
  gamer: {
    name: 'Gamer',
    icon: 'fa-puzzle-piece',
    perBallot: true,
    desc: 'Ballot about games',
    color: '#9b59b6'
  },
  movie_lover: {
    name: 'Movie Lover',
    icon: 'fa-film',
    perBallot: true,
    desc: 'Ballot about movies',
    color: '#c0392b'
  },
  book_worm: {
    name: 'Book Worm',
    icon: 'fa-book',
    perBallot: true,
    desc: 'Ballot about books',
    color: '#795548'
  },
  foody: {
    name: 'Foody',
    icon: 'fa-cutlery',
    perBallot: true,
    desc: 'Ballot about food',
    color: '#e91e63'
  },
  so_many_choices: {
    name: 'So Many Choices',
    icon: 'fa-list',
    perBallot: true,
    desc: 'Lots of candidates',
    color: '#00bcd4'
  },
  tinkerer: {
    name: 'Tinkerer',
    icon: 'fa-wrench',
    perBallot: true,
    desc: 'Used kickback URL or custom HTML',
    color: '#ff5722'
  },
  shutterbug: {
    name: 'Shutterbug',
    icon: 'fa-camera',
    perBallot: true,
    desc: 'Added images to candidates',
    color: '#8d6e63'
  },
  linker: {
    name: 'Linker',
    icon: 'fa-link',
    perBallot: true,
    desc: 'Added links to candidates',
    color: '#0288d1'
  },
  // Tier 2: Progress badges (derived from tier-1 counts)
  serial_crafter: {
    name: 'Serial Crafter',
    icon: 'fa-scissors',
    requires: 'qualified',
    target: 10,
    desc: 'Hosted 10 times',
    color: '#ff9800'
  },
  pollster: {
    name: 'Pollster',
    icon: 'fa-list-alt',
    requires: 'qualified',
    target: 25,
    desc: 'Hosted 25 times',
    color: '#607d8b'
  },
  big_time_gamer: {
    name: 'Big Time Gamer',
    icon: 'fa-puzzle-piece',
    requires: 'gamer',
    target: 15,
    desc: 'Hosted 15 gamer ballots',
    color: '#673ab7'
  },
  big_time_movie_lover: {
    name: 'Huge Movie Lover',
    icon: 'fa-film',
    requires: 'movie_lover',
    target: 15,
    desc: 'Hosted 15 movie ballots',
    color: '#f44336'
  }
};

export default BADGE_META;
