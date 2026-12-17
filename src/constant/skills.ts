export type CloudItem =
  | { type: "empty" }
  | { type: "skill"; name: string; category: string };

export interface CloudRow {
  direction: "left" | "right";
  duration: number;
  items: CloudItem[];
}

export const SKILL_CLOUD_ROWS: CloudRow[] = [
  {
    direction: "left",
    duration: 38,
    items: [
      { type: "skill", name: "React.js", category: "Frontend Architecture" },
      { type: "skill", name: "Next.js", category: "Full Stack Framework" },
      { type: "empty" },
      { type: "skill", name: "TypeScript", category: "Type-Safe Development" },
      { type: "empty" },
      { type: "skill", name: "JavaScript", category: "Core Language" },
      { type: "skill", name: "Tailwind CSS", category: "UI & Design System" },
      { type: "empty" },
      { type: "skill", name: "React Native", category: "Cross-Platform Mobile" },
      { type: "empty" },
      { type: "skill", name: "HTML5", category: "Semantic Markup" },
      { type: "skill", name: "CSS3", category: "Modern Styling" },
      { type: "empty" },
    ],
  },
  {
    direction: "right",
    duration: 46,
    items: [
      { type: "empty" },
      { type: "skill", name: "Node.js", category: "JavaScript Runtime" },
      { type: "skill", name: "NestJS", category: "Scalable Backend" },
      { type: "empty" },
      { type: "skill", name: "REST APIs", category: "API Architecture" },
      { type: "empty" },
      { type: "skill", name: "WebSockets", category: "Real-time Telemetry" },
      { type: "skill", name: "GraphQL", category: "Data Querying" },
      { type: "empty" },
      { type: "skill", name: "Redis", category: "Cache & Pub/Sub" },
      { type: "empty" },
      { type: "skill", name: "BullMQ", category: "Background Job Queues" },
      { type: "skill", name: "Salesforce API", category: "Enterprise Integrations" },
    ],
  },
  {
    direction: "left",
    duration: 42,
    items: [
      { type: "skill", name: "PostgreSQL", category: "Relational Database" },
      { type: "empty" },
      { type: "skill", name: "Prisma ORM", category: "Database ORM" },
      { type: "skill", name: "MongoDB", category: "Document Database" },
      { type: "empty" },
      { type: "skill", name: "MySQL", category: "Relational Database" },
      { type: "empty" },
      { type: "skill", name: "Docker", category: "Containerization" },
      { type: "skill", name: "AWS S3", category: "Cloud Storage" },
      { type: "empty" },
      { type: "skill", name: "AWS", category: "Cloud Infrastructure" },
      { type: "skill", name: "Vercel", category: "Edge Cloud Platform" },
      { type: "empty" },
    ],
  },
  {
    direction: "right",
    duration: 50,
    items: [
      { type: "empty" },
      { type: "skill", name: "Git", category: "Version Control" },
      { type: "skill", name: "GitHub", category: "Code Collaboration" },
      { type: "empty" },
      { type: "skill", name: "GitLab", category: "DevOps & CI/CD" },
      { type: "empty" },
      { type: "skill", name: "Linux", category: "System Environment" },
      { type: "skill", name: "VS Code", category: "Development IDE" },
      { type: "empty" },
      { type: "skill", name: "Postman", category: "API Design & Testing" },
      { type: "empty" },
      { type: "skill", name: "VideoSDK", category: "WebRTC Audio/Video" },
      { type: "skill", name: "Google Drive API", category: "Cloud API Integration" },
    ],
  },
];

