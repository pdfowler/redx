const { default: nxScopes } = require('@commitlint/config-nx-scopes');
const scopeEnumRule = nxScopes.rules['scope-enum'];

module.exports = {
  extends: ['@commitlint/config-conventional', '@commitlint/config-nx-scopes'],
  rules: {
    'scope-enum': async ctx => {
      const [level, when, scopes] = await scopeEnumRule(ctx);
      return [level, when, [...scopes, 'speckit', 'dx']];
    },
  },
};
