# Security Policy

## Supported versions

Ajo Circles is pre-release software running on **Stellar testnet only**. The `main` branch is the only supported version. The contracts have **not been audited**; do not deploy them to mainnet or use them with real funds.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Include:

- what is affected and how severe you think it is,
- steps or a proof of concept to reproduce it,
- any suggested fix.

We aim to acknowledge reports within 3 working days and to agree a fix and disclosure timeline with you within 10 working days. We will credit you in the release notes unless you ask us not to.

## Scope

In scope for this repository: Authentication (challenge/verify and JWTs), anything that leaks email addresses or the faucet issuer key, SQL injection, and indexer bugs that could show members false balances or payout state.

Out of scope: issues in third-party dependencies (report them upstream, but do tell us if Ajo Circles is affected), denial of service against public testnet infrastructure, and social engineering.
