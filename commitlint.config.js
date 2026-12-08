// Conventional Commits — drives release-please versioning and the changelog e-mail.
/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      ['web', 'extension', 'shared', 'ui', 'infra', 'backend', 'ci', 'deps', 'docs', 'repo', 'release'],
    ],
    'subject-case': [2, 'never', ['upper-case', 'pascal-case', 'start-case']],
    'header-max-length': [2, 'always', 100],
  },
};
