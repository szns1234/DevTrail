import tseslint from 'typescript-eslint';
export default tseslint.config(
    { ignores: ['node_modules/**', 'out/**', 'release/**', 'test-results/**'] },
    ...tseslint.configs.recommended,
    { rules: { '@typescript-eslint/no-explicit-any': 'off' } }
);
