import base from './translation.config.mjs';
export default { ...base,
  testMatch: /(?:machine-translation|localization|results-close|recent-pagination|recent-retention|auth-email|ios-vote-sharing|feedback)\.spec\.mjs/,
};
