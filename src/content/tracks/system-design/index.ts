import type { LearningTrack } from "../../types";
import { requirementsAndEstimation } from "./requirements-and-estimation";
import { cachingStrategies } from "./caching-strategies";
import { rateLimiting } from "./rate-limiting";
import { designUrlShortener } from "./design-url-shortener";
import { designWebhookDelivery } from "./design-webhook-delivery";

const track: LearningTrack = {
  id: "system-design",
  title: "System Design",
  description:
    "From requirements and capacity estimates to the building blocks — caches, rate limiters, load balancers, queues — and end-to-end designs of real systems.",
  icon: "layout",
  modules: [
    {
      id: "sd-foundations",
      title: "Foundations",
      description: "Scope the problem, size it, and shape the interfaces and data before choosing components.",
      lessons: [requirementsAndEstimation],
      planned: ["API design", "Database schema design"],
    },
    {
      id: "sd-building-blocks",
      title: "Building blocks",
      description: "The components most designs are assembled from, and the trade-offs each one brings.",
      lessons: [cachingStrategies, rateLimiting],
      planned: ["Load balancing", "Database scaling", "Message brokers", "Object storage"],
    },
    {
      id: "sd-case-studies",
      title: "Design case studies",
      description: "End-to-end designs that combine the building blocks under realistic requirements.",
      lessons: [designUrlShortener, designWebhookDelivery],
      planned: [
        "Notifications system",
        "Chat application",
        "File upload service",
        "Notification delivery system",
      ],
    },
  ],
};

export default track;
