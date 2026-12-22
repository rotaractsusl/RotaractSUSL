export interface LeaderboardRoleDefinition {
  role: string;
  defaultOrder: number;
  board: "executive" | "director";
  aliases: string[];
}

export interface LeaderboardFacultyDefinition {
  faculty: string;
  aliases: string[];
}

export interface ParsedLeaderboardFilename {
  name: string;
  role: string;
  positionOrder: number;
  faculty: string;
  phone: string;
  matchedFields: Array<"name" | "role" | "faculty" | "phone">;
}

export const LEADERBOARD_ROLES: LeaderboardRoleDefinition[] = [
  {
    role: "President",
    defaultOrder: 1,
    board: "executive",
    aliases: ["president"],
  },
  {
    role: "Vice President",
    defaultOrder: 2,
    board: "executive",
    aliases: ["vice president", "vp"],
  },
  {
    role: "Secretary",
    defaultOrder: 3,
    board: "executive",
    aliases: ["secretary"],
  },
  {
    role: "Assistant Secretary",
    defaultOrder: 4,
    board: "executive",
    aliases: ["assistant secretary", "vice secretary", "asst. secretary", "asst secretary"],
  },
  {
    role: "Treasurer",
    defaultOrder: 5,
    board: "executive",
    aliases: ["treasurer"],
  },
  {
    role: "Assistant Treasurer",
    defaultOrder: 6,
    board: "executive",
    aliases: ["assistant treasurer", "vice treasurer", "asst. treasurer", "asst treasurer"],
  },
  {
    role: "Editor",
    defaultOrder: 7,
    board: "executive",
    aliases: ["editor"],
  },
  {
    role: "Sergeant at Arms",
    defaultOrder: 8,
    board: "executive",
    aliases: ["sergeant at arms", "sergeant-at-arms", "sgt. at arms", "sgt at arms", "saa"],
  },
  {
    role: "Club Service",
    defaultOrder: 10,
    board: "director",
    aliases: ["director of club service", "club service"],
  },
  {
    role: "Community Service",
    defaultOrder: 11,
    board: "director",
    aliases: ["director of community service", "community service"],
  },
  {
    role: "International Service",
    defaultOrder: 12,
    board: "director",
    aliases: [
      "director of international services",
      "director of international service",
      "international services",
      "international service",
    ],
  },
  {
    role: "Professional Development",
    defaultOrder: 13,
    board: "director",
    aliases: ["director of professional development", "professional development"],
  },
  {
    role: "Finance",
    defaultOrder: 14,
    board: "director",
    aliases: [
      "director of finance & partnerships",
      "director of finance and partnerships",
      "finance & partnerships",
      "finance and partnerships",
      "director of finance",
      "finance",
    ],
  },
  {
    role: "Membership Development",
    defaultOrder: 15,
    board: "director",
    aliases: [
      "director of membership development",
      "membership development",
      "director of foundation",
      "foundation",
    ],
  },
  {
    role: "Public Relations",
    defaultOrder: 16,
    board: "director",
    aliases: [
      "director of communication and public image",
      "communication and public image",
      "director of public relations",
      "public relations",
      "public image",
      "pr",
    ],
  },
  {
    role: "Sports and Recreational Activities",
    defaultOrder: 17,
    board: "director",
    aliases: [
      "director of sports and recreational activities",
      "director of sports & recreational activities",
      "sports and recreational activities",
      "sports & recreational activities",
      "sports and recreation",
      "sports & recreation",
      "sports",
    ],
  },
];

export const LEADERBOARD_FACULTIES: LeaderboardFacultyDefinition[] = [
  {
    faculty: "Faculty of Agricultural Sciences",
    aliases: [
      "faculty of agricultural sciences",
      "faculty of agricultural",
      "agricultural sciences",
      "agricultural",
      "fag",
    ],
  },
  {
    faculty: "Faculty of Applied Sciences",
    aliases: [
      "faculty of applied sciences",
      "faculty of applied",
      "applied sciences",
      "applied",
      "fas",
    ],
  },
  {
    faculty: "Faculty of Geomatics",
    aliases: ["faculty of geomatics", "geomatics", "fg"],
  },
  {
    faculty: "Faculty of Management Studies",
    aliases: [
      "faculty of management studies",
      "faculty of management",
      "management studies",
      "management",
      "fms",
    ],
  },
  {
    faculty: "Faculty of Medicine",
    aliases: ["faculty of medicine", "medicine", "fm"],
  },
  {
    faculty: "Faculty of Social Sciences and Languages",
    aliases: [
      "faculty of social sciences and languages",
      "faculty of social sciences & languages",
      "social sciences and languages",
      "social sciences & languages",
      "faculty of social sciences",
      "social sciences",
      "fssl",
    ],
  },
  {
    faculty: "Faculty of Computing",
    aliases: ["faculty of computing", "computing", "foc"],
  },
  {
    faculty: "Faculty of Technology",
    aliases: ["faculty of technology", "technology", "fot"],
  },
];

export function getDefaultOrderForRole(role: string): number {
  const normalized = (role || "").trim().toLowerCase();
  if (!normalized) return 0;
  const exact = LEADERBOARD_ROLES.find((r) => r.role.toLowerCase() === normalized);
  if (exact) return exact.defaultOrder;
  const byAlias = LEADERBOARD_ROLES.find((r) =>
    r.aliases.some((alias) => alias.toLowerCase() === normalized)
  );
  return byAlias ? byAlias.defaultOrder : 0;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildFlexiblePhraseRegex(phrase: string, allowDirectorPrefix = false): RegExp {
  // Replace spaces/hyphens with flexible separator matching spaces, underscores, hyphens
  const tokens = phrase
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map(escapeRegex);
  const body = allowDirectorPrefix
    ? `(?:(?:joint|join|co)[\\s_\\-]+)?(?:(?:director|dir)\\.?[\\s_\\-]+(?:of|in)[\\s_\\-]+)?${tokens.join("[\\s_\\-]+")}`
    : tokens.join("[\\s_\\-]+");
  // Match whole token boundaries (allowing separators/punctuation/dots/start/end around match)
  return new RegExp(`(?:^|[\\s_|,\\-–—.])${body}(?=$|[\\s_|,\\-–—.])`, "i");
}

function formatName(raw: string): string {
  let cleaned = raw
    // Convert common separators to spaces
    .replace(/[_|–—]+/g, " ")
    // Replace hyphens surrounded by spaces or standalone dashes
    .replace(/\s-\s/g, " ")
    // Remove leading/trailing punctuation/dashes
    .replace(/^[\s\-,.]+|[\s\-,.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Remove standalone Rtr. / Rtr / RTR. / RTR tokens anywhere
  cleaned = cleaned
    .replace(/(?:^|\s)rtr\.?(?=\s|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Also strip leading Rtr. glued to a name (e.g., Rtr.Dulyani)
  cleaned = cleaned.replace(/^rtr\.?\s*/i, "").trim();

  // Separate joined initials like M.D.K.K.Basnayake -> M.D.K.K. Basnayake
  cleaned = cleaned.replace(/([A-Za-z]\.)([A-Za-z]{2,})/g, "$1 $2");

  // Strip leftover stray dashes or punctuation on ends
  cleaned = cleaned.replace(/^[\s\-,.]+|[\s\-,.]+$/g, "").replace(/\s+/g, " ").trim();

  if (!cleaned) return "";

  return cleaned
    .split(" ")
    .map((word) => {
      // Preserve dotted initials (e.g., M.D.K.K., S.N.)
      if (/^(?:[a-zA-Z]\.)+[a-zA-Z]?$/.test(word)) {
        return word.toUpperCase();
      }
      // Title-case words that are all-lowercase or all-uppercase
      if (word === word.toLowerCase() || word === word.toUpperCase()) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      return word;
    })
    .join(" ");
}

export function parseLeaderboardFilename(fileName: string): ParsedLeaderboardFilename {
  const matchedFields: Array<"name" | "role" | "faculty" | "phone"> = [];

  if (!fileName || typeof fileName !== "string") {
    return { name: "", role: "", positionOrder: 0, faculty: "", phone: "", matchedFields };
  }

  // 1. Strip path prefix and file extension (including stray typo suffix like 0743681696jpg.jpg)
  const baseWithExt = fileName.replace(/\\/g, "/").split("/").pop() || "";
  let working = baseWithExt.replace(/\.[^/.]+$/, "").replace(/\s*\.?\s*(?:jpe?g|png|webp)\s*$/i, "");

  // 2. Extract Sri Lankan phone number
  let phone = "";
  const phoneRegex = /(?:\+?94[\s-]?|0)7\d(?:[\s-]?\d){7}/;
  const phoneMatch = working.match(phoneRegex);
  if (phoneMatch) {
    const rawPhone = phoneMatch[0].replace(/\s+/g, " ").trim();
    const digitsOnly = rawPhone.replace(/\D/g, "");
    if (/^07\d{8}$/.test(digitsOnly)) {
      phone = `${digitsOnly.slice(0, 3)} ${digitsOnly.slice(3, 6)} ${digitsOnly.slice(6)}`;
    } else {
      phone = rawPhone;
    }
    working = working.replace(phoneMatch[0], " ");
    matchedFields.push("phone");
  }

  // 3. Match Faculty (longest alias first)
  let faculty = "";
  const facultyCandidates = LEADERBOARD_FACULTIES.flatMap((def) =>
    def.aliases.map((alias) => ({ faculty: def.faculty, alias }))
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const candidate of facultyCandidates) {
    // Avoid matching tiny 2-3 letter acronyms unless surrounded cleanly as uppercase token or exact segment
    const isShortCode = candidate.alias.length <= 4;
    const regex = isShortCode
      ? new RegExp(`(?:^|[\\s_|,\\-–—])${escapeRegex(candidate.alias)}(?=$|[\\s_|,\\-–—])`, "i")
      : buildFlexiblePhraseRegex(candidate.alias, false);

    const match = working.match(regex);
    if (match && match.index !== undefined) {
      // Extra guard for short codes: avoid matching inside ordinary names unless uppercase/delimited
      if (isShortCode && match[0].trim() !== match[0].trim().toUpperCase()) {
        continue;
      }
      faculty = candidate.faculty;
      const start = match.index;
      const end = start + match[0].length;
      working = `${working.slice(0, start)} ${working.slice(end)}`;
      matchedFields.push("faculty");
      break;
    }
  }

  // 4. Match Role (longest alias first)
  let role = "";
  let positionOrder = 0;
  const roleCandidates = LEADERBOARD_ROLES.flatMap((def) =>
    def.aliases.map((alias) => ({
      role: def.role,
      defaultOrder: def.defaultOrder,
      alias,
    }))
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const candidate of roleCandidates) {
    const isShortCode = candidate.alias.length <= 3;
    const regex = isShortCode
      ? new RegExp(`(?:^|[\\s_|,\\-–—])${escapeRegex(candidate.alias)}(?=$|[\\s_|,\\-–—])`, "i")
      : buildFlexiblePhraseRegex(candidate.alias, true);

    const match = working.match(regex);
    if (match && match.index !== undefined) {
      if (isShortCode && match[0].trim() !== match[0].trim().toUpperCase()) {
        continue;
      }
      role = candidate.role;
      positionOrder = candidate.defaultOrder;
      const start = match.index;
      const end = start + match[0].length;
      working = `${working.slice(0, start)} ${working.slice(end)}`;
      matchedFields.push("role");
      break;
    }
  }

  // 5. Clean remaining text for Name
  const name = formatName(working);
  if (name) {
    matchedFields.unshift("name");
  }

  return {
    name,
    role,
    positionOrder,
    faculty,
    phone,
    matchedFields,
  };
}
