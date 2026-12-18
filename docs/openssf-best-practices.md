# OpenSSF Best Practices – form answers / form cevapları

Rozet: <https://www.bestpractices.dev>. Bu dosya "passing" seviyesindeki her sorunun cevabını ve formdaki
**Justification** (gerekçe) kutusuna yapıştırılacak metni içerir. *Met* = karşılanıyor, *Unmet* = karşılanmıyor,
*N/A* = bu projeye uygulanmaz.

This file lists the answer and the justification text for every "passing" criterion.

**Project info / Proje bilgileri**

- Name: `Chalkboard Wallpaper`
- Description: `An interactive chalkboard wallpaper for Windows (Lively Wallpaper), with notes, to-do lists, boards, backups and a lock screen image.`
- Project URL: `https://github.com/asafgiray/chalkboard-wallpaper`
- Repository URL: `https://github.com/asafgiray/chalkboard-wallpaper`
- Implementation languages: `JavaScript, PowerShell, Python`
- License: `MIT`

## Basics

| Criterion | Answer | Justification |
|---|---|---|
| `description_good` | **Met** | The README explains what the project does and how to install it: https://github.com/asafgiray/chalkboard-wallpaper#readme |
| `interact` | **Met** | Download, install, issues and contribution info: https://github.com/asafgiray/chalkboard-wallpaper#readme, https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CONTRIBUTING.md |
| `contribution` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CONTRIBUTING.md |
| `contribution_requirements` | **Met** | Code style, test policy and checks are listed in https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CONTRIBUTING.md |
| `floss_license` | **Met** | MIT License |
| `floss_license_osi` | **Met** | MIT is OSI-approved. |
| `license_location` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/blob/main/LICENSE |
| `documentation_basics` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper#readme (install, usage, backups, FAQ, in English and Turkish) |
| `documentation_interface` | **Met** | Usage table and developer section in the README; the helper's local HTTP interface is documented in https://github.com/asafgiray/chalkboard-wallpaper/blob/main/helper/ChalkboardHelper.ps1 and wallpaper/js/storage.js |
| `sites_https` | **Met** | GitHub (HTTPS only). |
| `discussion` | **Met** | GitHub issues: https://github.com/asafgiray/chalkboard-wallpaper/issues |
| `english` | **Met** | Documentation and issue tracker accept English (and Turkish). |
| `maintained` | **Met** | Actively maintained; see the commit history and CHANGELOG.md. |

## Change Control

| Criterion | Answer | Justification |
|---|---|---|
| `repo_public` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper |
| `repo_track` | **Met** | Git on GitHub. |
| `repo_interim` | **Met** | Every change is committed publicly; CI runs on every commit. |
| `repo_distributed` | **Met** | Git. |
| `version_unique` | **Met** | Version in wallpaper/js/config.js and LivelyInfo.json, listed in https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CHANGELOG.md |
| `version_semver` | **Met** | Semantic Versioning (e.g. 4.1.0). |
| `version_tags` | **Met*** | * Mark Met after a version tag (e.g. v4.1.0) exists; until then Unmet (it is only a SHOULD). |
| `release_notes` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CHANGELOG.md |
| `release_notes_vulns` | **N/A** | No vulnerabilities with a CVE have been fixed; security fixes are still listed in CHANGELOG.md. |

## Reporting

| Criterion | Answer | Justification |
|---|---|---|
| `report_process` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CONTRIBUTING.md and https://github.com/asafgiray/chalkboard-wallpaper/issues |
| `report_tracker` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/issues |
| `report_responses` | **N/A** | No bug reports received yet. (Choose Met once you have answered reports.) |
| `enhancement_responses` | **N/A** | No enhancement requests received yet. |
| `report_archive` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/issues (public, searchable) |
| `vulnerability_report_process` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/blob/main/SECURITY.md |
| `vulnerability_report_private` | **Met** | GitHub private vulnerability reporting: https://github.com/asafgiray/chalkboard-wallpaper/security/advisories/new |
| `vulnerability_report_response` | **N/A** | No vulnerability reports received yet; SECURITY.md commits to a reply within 7 days. |

## Quality

| Criterion | Answer | Justification |
|---|---|---|
| `build` | **Met** | No compilation needed; python tools/build_dist.py builds the release zips. |
| `build_common_tools` | **Met** | Python standard library only. |
| `build_floss_tools` | **Met** | Python (FLOSS). |
| `test` | **Met** | 4 automated suites in tests/, documented in the README: https://github.com/asafgiray/chalkboard-wallpaper#for-developers--geliştiriciler-için |
| `test_invocation` | **Met** | python tests/run_tests.py (and stress_tests.py, attack_tests.py, setup_tests.py) |
| `test_most` | **Met** | 200+ checks covering features, upgrades, encryption, security attacks and setup. |
| `test_continuous_integration` | **Met** | GitHub Actions on every push and pull request (Linux + Windows): https://github.com/asafgiray/chalkboard-wallpaper/actions/workflows/tests.yml |
| `test_policy` | **Met** | https://github.com/asafgiray/chalkboard-wallpaper/blob/main/CONTRIBUTING.md (Test policy) |
| `tests_are_added` | **Met** | Recent changes (session token, encryption, setup) were added together with tests. |
| `tests_documented_added` | **Met** | CONTRIBUTING.md requires tests with every change. |
| `warnings` | **Met** | JavaScript runs as ES modules (strict mode); CodeQL runs on every push; tests fail on any page error or CSP violation. |
| `warnings_fixed` | **Met** | CodeQL reports no open alerts. |
| `warnings_strict` | **Met** | Strict mode JavaScript and strict CSP; any runtime error fails CI. |

## Security

| Criterion | Answer | Justification |
|---|---|---|
| `know_secure_design` | **Met** | [Only if true for you] Design documented in SECURITY.md (least privilege, loopback only, input validation, CSP). |
| `know_common_errors` | **Met** | [Only if true for you] Attack test suite covers XSS, DNS rebinding, CSRF, path traversal, DoS, decompression bombs. |
| `crypto_published` | **Met** | Uses only Windows DPAPI (AES-256) and the OS CSPRNG; no custom algorithms. |
| `crypto_call` | **Met** | Calls OS crypto APIs (ProtectedData, RandomNumberGenerator); implements no crypto itself. |
| `crypto_floss` | **Met** | Standard algorithms (AES) with FLOSS implementations; encryption is optional (falls back if DPAPI is unavailable). |
| `crypto_keylength` | **Met** | 256-bit session token; DPAPI uses AES-256 on supported Windows versions. |
| `crypto_working` | **Met** | No broken algorithms are used. |
| `crypto_weaknesses` | **Met** | No SHA-1/MD5 or other weak algorithms are used for security. |
| `crypto_pfs` | **N/A** | No network protocol: the helper listens on 127.0.0.1 only. |
| `crypto_password_storage` | **N/A** | The software stores no passwords. |
| `crypto_random` | **Met** | Session token from System.Security.Cryptography.RandomNumberGenerator. |
| `delivery_mitm` | **Met** | Delivered over HTTPS from GitHub; SHA256SUMS.txt in dist/. |
| `delivery_unsigned` | **Met** | No hashes are fetched over HTTP. |
| `vulnerabilities_fixed_60_days` | **Met** | No known unpatched vulnerabilities; 4.0.1 fixed all self-found issues the same day. |
| `vulnerabilities_critical_fixed` | **Met** | No critical vulnerabilities known. |
| `no_leaked_credentials` | **Met** | No credentials in the repository; GitHub secret scanning and push protection are on. |

## Analysis

| Criterion | Answer | Justification |
|---|---|---|
| `static_analysis` | **Met** | CodeQL on every push: https://github.com/asafgiray/chalkboard-wallpaper/actions/workflows/codeql.yml |
| `static_analysis_common_vulnerabilities` | **Met** | CodeQL security-extended queries. |
| `static_analysis_fixed` | **Met** | No open medium/high CodeQL alerts. |
| `static_analysis_often` | **Met** | On every push and weekly. |
| `dynamic_analysis` | **Met** | tests/attack_tests.py sends malformed HTTP, oversized/nested JSON, PNG bombs, path tricks; tests/stress_tests.py runs extreme inputs. |
| `dynamic_analysis_unsafe` | **N/A** | JavaScript and PowerShell are memory-safe. |
| `dynamic_analysis_enable_assertions` | **Unmet** | (SHOULD only; leave Unmet.) |
| `dynamic_analysis_fixed` | **Met** | All issues found (4.0.1) were fixed; see CHANGELOG.md. |
