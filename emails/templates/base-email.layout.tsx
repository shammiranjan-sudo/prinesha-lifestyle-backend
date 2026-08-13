import type { ReactNode } from "react";

/**
 * Shared HTML shell every transactional email renders inside. Kept
 * table-based/inline-styled for maximum email-client compatibility. No
 * concrete emails (order confirmation, welcome, etc.) are defined yet —
 * those are business features.
 */
export function BaseEmailLayout({ children, previewText }: { children: ReactNode; previewText?: string }) {
  return (
    <html>
      <body style={{ margin: 0, padding: 0, backgroundColor: "#f4f4f5", fontFamily: "system-ui, sans-serif" }}>
        {previewText ? (
          <span style={{ display: "none" }}>{previewText}</span>
        ) : null}
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              <td align="center" style={{ padding: "24px" }}>
                <table role="presentation" width="600" cellPadding={0} cellSpacing={0} style={{ backgroundColor: "#ffffff", borderRadius: 8 }}>
                  <tbody>
                    <tr>
                      <td style={{ padding: "32px" }}>{children}</td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}
