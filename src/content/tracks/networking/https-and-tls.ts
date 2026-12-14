import type { Lesson } from "../../types";

export const httpsAndTls: Lesson = {
  id: "https-and-tls",
  title: "HTTPS and TLS",
  summary:
    "How the TLS 1.3 handshake agrees on keys in one round trip, how certificates prove a server's identity, and what an observer can still see.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "tls",
    "ssl",
    "https",
    "tls 1.3",
    "handshake",
    "certificate",
    "x.509",
    "certificate authority",
    "ca",
    "chain of trust",
    "intermediate certificate",
    "sni",
    "ech",
    "ecdhe",
    "forward secrecy",
    "openssl",
    "mtls",
  ],
  concepts: [
    {
      id: "tls13-handshake",
      name: "TLS 1.3 handshake",
      summary: "Client and server exchange ephemeral key shares and authenticate the server in a single round trip.",
    },
    {
      id: "tls-certificate-chain",
      name: "Certificate chain of trust",
      summary: "A server certificate is trusted because it chains through intermediates to a root CA in the client's trust store.",
    },
    {
      id: "tls-forward-secrecy",
      name: "Forward secrecy",
      summary: "Session keys come from ephemeral key exchange, so a later leak of the server's private key can't decrypt recorded traffic.",
    },
    {
      id: "tls-visible-metadata",
      name: "What TLS does not hide",
      summary: "IP addresses, ports, the SNI hostname, timing and sizes remain visible to anyone on the path.",
    },
  ],

  intro: `**HTTPS** is HTTP sent inside a **TLS** connection. TLS gives you three things: **confidentiality** (nobody on the path can read the traffic), **integrity** (nobody can modify it undetected) and **authentication** (you're talking to the real \`api.example.com\`, not an impostor).

In **TLS 1.3**, the handshake takes one round trip. Client and server each contribute an ephemeral key share and derive the same secret keys; the server proves its identity with a **certificate** — signed by a chain of authorities the client already trusts — and a signature made with the certificate's private key.`,

  why: `TLS failures are a common class of outage: an expired certificate, a missing intermediate, a hostname mismatch, a client that doesn't trust a new CA. They appear as opaque errors like \`x509: certificate signed by unknown authority\`, and fixing them quickly requires knowing how validation actually works.

You also need an accurate model of what TLS protects — for privacy reviews, for debugging through proxies, and for deciding where to terminate TLS in your infrastructure.`,

  explanation: `### The TLS 1.3 handshake

\`\`\`mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: ClientHello (key share, SNI, ALPN, cipher suites)
  S->>C: ServerHello (key share)
  S->>C: Certificate, CertificateVerify, Finished (encrypted)
  C->>S: Finished (encrypted)
  C->>S: HTTP request (encrypted)
\`\`\`

1. **ClientHello** — supported cipher suites, an ephemeral **key share** (typically X25519), the hostname it wants (**SNI**), and the application protocols it speaks (**ALPN**: \`h2\`, \`http/1.1\`).
2. **ServerHello** — the chosen suite and the server's key share. Both sides can now compute a shared secret (ECDHE) and derive handshake keys; **everything after this is encrypted**.
3. The server sends its **certificate chain**, a **CertificateVerify** — a signature over the handshake transcript using the certificate's private key, proving it owns the certificate — and **Finished**, a MAC over the transcript proving nothing was tampered with.
4. The client validates the chain and signature, sends its own **Finished**, and can immediately send the HTTP request.

Total: **one round trip** before application data. TLS 1.2 needed two.

### Forward secrecy

The traffic keys come from the ephemeral key shares, which are discarded after the handshake. The certificate's long-term private key is only used to *sign*. So if that private key leaks next year, an attacker who recorded today's traffic still can't decrypt it. TLS 1.3 removed the older RSA key exchange that lacked this property.

### Certificates and the chain of trust

An X.509 certificate binds a **public key** to **names** (in the Subject Alternative Name, SAN, extension), with a validity period, signed by an issuer.

\`\`\`text
Root CA            (self-signed; pre-installed in the OS/browser trust store)
  └─ Intermediate  (signed by the root; kept online to issue certificates)
       └─ Leaf: api.example.com   (signed by the intermediate)
\`\`\`

The server sends the **leaf plus intermediates**; the client supplies the root from its own trust store. The client checks:

- each signature in the chain, up to a trusted root,
- validity dates on every certificate,
- that the hostname it connected to matches a SAN entry (the old Common Name field is ignored by modern clients),
- key usage constraints, and — inconsistently across clients — revocation.

Roots sign intermediates rather than leaves so that root keys can be kept offline.

### What's encrypted and what isn't

| Visible to someone on the path | Encrypted |
| --- | --- |
| Client and server IP addresses and ports | URL path and query string |
| SNI hostname in the ClientHello (unless ECH) | Method, headers, cookies, \`Authorization\` |
| ALPN values offered | Request and response bodies |
| Timing, packet sizes, total volume | Status code |
| DNS lookups, unless using DoH/DoT | Server certificate (in TLS 1.3) |

So an observer can tell you visited \`bank.example\` and roughly how much data moved, but not which page or what you sent. **Encrypted Client Hello (ECH)** encrypts the SNI too, but it requires support on both ends and is not yet universal.

### Where TLS terminates

TLS protects the hop between its two endpoints. If a load balancer or CDN terminates TLS, it sees plaintext, and the hop behind it is protected only if you re-encrypt. For service-to-service authentication, **mutual TLS (mTLS)** has the client present a certificate too.`,

  deepDives: [
    {
      title: "Session resumption and 0-RTT",
      body: `After a full handshake, the server can give the client a **session ticket** (a pre-shared key, PSK). On the next connection, the client offers it in the ClientHello and the server can skip sending and verifying certificates. With a fresh key share alongside the PSK, forward secrecy is preserved.

TLS 1.3 also allows **0-RTT early data**: the client sends the HTTP request *in the first flight*, encrypted under keys derived from the PSK, without waiting for any response. That saves a full round trip, but early data has a sharp edge: **it can be replayed**. An attacker who captures the first flight can resend it, and the server may process the request twice.

So servers and CDNs that enable 0-RTT typically accept it only for idempotent requests (e.g. \`GET\` without side effects), and can signal the risk to the origin with the \`Early-Data: 1\` header (RFC 8470); the origin can reply \`425 Too Early\` to force a retry after the full handshake. Never let 0-RTT carry a payment or a state-changing \`POST\`.`,
    },
  ],

  example: {
    title: "Inspecting a server's chain with openssl",
    body: `\`\`\`bash
$ openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null
\`\`\`

\`\`\`text
CONNECTED(00000003)
depth=2 C = US, O = Internet Security Research Group, CN = ISRG Root X1
verify return:1
depth=1 C = US, O = Let's Encrypt, CN = R11
verify return:1
depth=0 CN = api.example.com
verify return:1
---
Certificate chain
 0 s:CN = api.example.com
   i:C = US, O = Let's Encrypt, CN = R11
 1 s:C = US, O = Let's Encrypt, CN = R11
   i:C = US, O = Internet Security Research Group, CN = ISRG Root X1
---
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
Verify return code: 0 (ok)
\`\`\`

- \`-servername\` sets SNI. Without it, a server hosting many names may return a default certificate.
- \`s:\` is the subject, \`i:\` the issuer. Each issuer should be the next certificate's subject, ending at a root in the local trust store.
- The server sent entries 0 and 1 — leaf and intermediate. The root comes from the client.
- \`Verify return code: 0 (ok)\` means the chain validated. A missing intermediate typically shows \`unable to get local issuer certificate\`.

Check the names and expiry of the leaf:

\`\`\`bash
$ openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null 2>/dev/null \\
    | openssl x509 -noout -enddate -ext subjectAltName
notAfter=Mar  4 09:12:44 2027 GMT
X509v3 Subject Alternative Name:
    DNS:api.example.com, DNS:api-eu.example.com
\`\`\``,
  },

  scenario: {
    title: "Works in the browser, fails everywhere else",
    body: `After a manual certificate renewal, the public API looked fine in Chrome, but partner integrations started failing: Go clients logged \`x509: certificate signed by unknown authority\`, Java clients \`PKIX path building failed\`, and \`curl\` reported \`unable to get local issuer certificate\`.

**What happened:** the engineer installed only the leaf certificate (\`cert.pem\`) on the load balancer, not the full chain (\`fullchain.pem\`). Desktop browsers often paper over a missing intermediate — they may have it cached from other sites or fetch it via the certificate's Authority Information Access URL. Most non-browser TLS libraries do neither and fail validation.

**The fix:** deploy the leaf plus intermediate chain, then verify from a non-browser client with \`openssl s_client\` (the chain should show depth 0 and 1 from the server). To prevent recurrence: automate renewal with ACME (which emits the full chain), add a synthetic check that validates the chain with a strict client, and alert on certificates expiring within 14 days.`,
  },

  misconceptions: [
    {
      myth: "HTTPS hides which website you are visiting.",
      reality:
        "The destination IP and, unless Encrypted Client Hello is used, the SNI hostname are visible. Only the path, headers and bodies are hidden.",
    },
    {
      myth: "The server's certificate private key is used to encrypt the traffic.",
      reality:
        "In TLS 1.3 traffic keys come from an ephemeral key exchange. The certificate key only signs the handshake to prove identity.",
    },
    {
      myth: "If a certificate works in my browser, it's configured correctly.",
      reality:
        "Browsers can fill in missing intermediates from cache or by fetching them. Test with `openssl s_client` or `curl` to see what strict clients see.",
    },
    {
      myth: "The server should send the root certificate in its chain.",
      reality:
        "Clients must already have the root in their trust store; sending it is unnecessary. The intermediates are what must be sent.",
    },
  ],

  questions: [
    {
      id: "https-and-tls-q1",
      type: "mcq",
      conceptId: "tls13-handshake",
      prompt: "In a TLS 1.3 handshake, what proves to the client that the server actually holds the private key for its certificate?",
      options: [
        {
          text: "The certificate's signature from the issuing CA",
          explanation:
            "That proves the CA vouched for the binding of name and public key. Anyone can copy a public certificate; it proves nothing about possession of the key.",
        },
        {
          text: "The `CertificateVerify` message: a signature over the handshake transcript made with that private key",
          explanation:
            "Correct. Only the holder of the private key can produce a valid signature over this specific handshake, so a replayed certificate is useless.",
        },
        {
          text: "The server's key share in the ServerHello",
          explanation:
            "The key share is ephemeral and unauthenticated on its own; it's the CertificateVerify signature that ties it to the certificate.",
        },
        {
          text: "The SNI value matching the certificate's SAN",
          explanation:
            "SNI is sent by the client. Matching it to the SAN checks the name, not that the server owns the key.",
        },
      ],
      answer: 1,
    },
    {
      id: "https-and-tls-q2",
      type: "truefalse",
      conceptId: "tls-visible-metadata",
      prompt: "A network observer watching HTTPS traffic can see the full URL, including the query string.",
      answer: false,
      explanation:
        "False. The path and query string travel inside the encrypted HTTP request. The observer sees IPs, ports, the SNI hostname (unless ECH is used), timing and sizes.",
    },
    {
      id: "https-and-tls-q3",
      type: "scenario",
      conceptId: "tls-certificate-chain",
      prompt:
        "A Java service calling your API fails with `PKIX path building failed`, but browsers load the API fine. `openssl s_client` shows only one certificate (depth 0) in the chain sent by the server. What do you do?",
      options: [
        {
          text: "Import your leaf certificate into the Java service's trust store.",
          explanation:
            "That works around it for one client by pinning trust to a single certificate, and it breaks at the next renewal. Fix the server.",
        },
        {
          text: "Configure the server to send the full chain: leaf plus intermediate certificates.",
          explanation:
            "Correct. Strict clients need the intermediates to build a path to a trusted root; browsers were filling the gap on their own.",
        },
        {
          text: "Disable certificate verification in the Java client.",
          explanation:
            "That removes authentication and exposes the connection to interception.",
        },
        {
          text: "Add the root CA certificate to the server's chain.",
          explanation:
            "The client already has the root. The missing link is the intermediate between the root and your leaf.",
        },
      ],
      answer: 1,
    },
    {
      id: "https-and-tls-q4",
      type: "short",
      conceptId: "tls-forward-secrecy",
      prompt: "Explain why stealing a server's TLS 1.3 private key does not let an attacker decrypt traffic they recorded last month.",
      reference:
        "In TLS 1.3 the session keys are derived from an ephemeral (EC)DHE exchange whose private values are discarded after each handshake. The certificate's private key is only used to sign the handshake, not to encrypt or transport keys. Without the ephemeral secrets, the recorded traffic can't be decrypted, even with the long-term key.",
      keyPoints: [
        "Session keys come from ephemeral key exchange",
        "Ephemeral secrets are discarded after the handshake",
        "Long-term key only signs (authentication)",
      ],
    },
  ],

  takeaways: [
    "TLS 1.3 agrees on keys with an ephemeral key exchange in one round trip, giving forward secrecy.",
    "The server proves its identity with a certificate chain to a trusted root and a `CertificateVerify` signature.",
    "Always serve the full chain (leaf plus intermediates); browsers hide missing intermediates, other clients don't.",
    "TLS hides paths, headers and bodies, but not IPs, ports, the SNI hostname, timing or sizes.",
    "Monitor certificate expiry and validate with a strict client such as `openssl s_client`.",
  ],
};
