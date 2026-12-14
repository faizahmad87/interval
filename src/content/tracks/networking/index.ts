import type { LearningTrack } from "../../types";
import { dnsResolution } from "./dns-resolution";
import { tcpHandshakeAndReliability } from "./tcp-handshake-and-reliability";
import { httpRequestLifecycle } from "./http-request-lifecycle";
import { httpsAndTls } from "./https-and-tls";
import { reverseProxiesAndLoadBalancing } from "./reverse-proxies-and-load-balancing";

const track: LearningTrack = {
  id: "networking",
  title: "Computer Networking",
  description:
    "What actually happens between a client and a server: addressing, DNS, TCP, HTTP, TLS, and the proxies and load balancers in the path.",
  icon: "network",
  modules: [
    {
      id: "net-foundations",
      title: "Foundations: names, addresses and transport",
      description: "How hosts are addressed and found, and how TCP and UDP move bytes between them.",
      lessons: [dnsResolution, tcpHandshakeAndReliability],
      planned: ["OSI and TCP/IP models", "IP addresses"],
    },
    {
      id: "net-web-protocols",
      title: "The web stack",
      description: "HTTP from URL to response, how TLS secures it, and the mechanisms built on top.",
      lessons: [httpRequestLifecycle, httpsAndTls],
      planned: ["HTTP methods and status codes", "Cookies and sessions", "WebSockets"],
    },
    {
      id: "net-traffic-infrastructure",
      title: "Traffic infrastructure",
      description: "The proxies and load balancers that sit between clients and your servers.",
      lessons: [reverseProxiesAndLoadBalancing],
    },
  ],
};

export default track;
