import type { LineCounts } from '@archanalyzer/contracts';
import type ts from 'typescript';
import { lineAt } from './syntax-tree.ts';

/** Collects the lines that contain a token. What is left is blank or comment. */
export function createLineCounter(root: ts.SourceFile) {
  const withToken = new Set<number>();
  return {
    addToken(token: ts.Node): void {
      if (token.getStart(root) >= token.end) return; // the end of the file, or a name missing after an error
      const last = lineAt(root, token.end);
      for (let line = lineAt(root, token.getStart(root)); line <= last; line++) withToken.add(line);
    },
    result(): LineCounts {
      const starts = root.getLineStarts();
      const counts: LineCounts = { total: 0, code: 0, comment: 0, blank: 0 };
      starts.forEach((start, index) => {
        if (start === root.text.length) return; // nothing after the last line break
        counts.total++;
        if (root.text.slice(start, starts[index + 1]).trim() === '') counts.blank++;
        else if (withToken.has(index + 1)) counts.code++;
        else counts.comment++;
      });
      return counts;
    },
  };
}
