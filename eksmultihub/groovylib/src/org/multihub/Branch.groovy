package org.multihub

/** Branch policy helpers. Exact comparisons only — never substring/regex matching (so `main-fix` or PR refs never count as main). */
class Branch implements Serializable {
  static boolean isMain(String branchName) { return branchName == 'main' }
}
