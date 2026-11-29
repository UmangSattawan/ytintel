import React, { useEffect, useState } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { getClientCache, setClientCache } from "../utils/clientCache";

interface GithubProfileData {
  login: string;
  name: string;
  avatarUrl: string;
  bio: string | null;
  htmlUrl: string;
  publicRepos: number | null;
  followers: number | null;
  following: number | null;
  location: string | null;
  fallback?: boolean;
}

const DEFAULT_PROFILE: GithubProfileData = {
  login: "UmangSattawan",
  name: "Umang Sattawan",
  avatarUrl: "https://github.com/UmangSattawan.png",
  bio: null,
  htmlUrl: "https://github.com/UmangSattawan",
  publicRepos: null,
  followers: null,
  following: null,
  location: null,
};

const CACHE_KEY = "github_creator_umangsattawan";
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export const GithubCreatorCard: React.FC = () => {
  const [profile, setProfile] = useState<GithubProfileData>(() => {
    const cached = getClientCache<GithubProfileData>(CACHE_KEY);
    return cached?.data || DEFAULT_PROFILE;
  });

  useEffect(() => {
    const cached = getClientCache<GithubProfileData>(CACHE_KEY);
    if (cached && !cached.data.fallback) return;

    let cancelled = false;
    fetch("/api/github/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const normalized: GithubProfileData = {
          login: data.login || DEFAULT_PROFILE.login,
          name: data.name || DEFAULT_PROFILE.name,
          avatarUrl: data.avatarUrl || DEFAULT_PROFILE.avatarUrl,
          bio: data.bio || null,
          htmlUrl: data.htmlUrl || DEFAULT_PROFILE.htmlUrl,
          publicRepos: typeof data.publicRepos === "number" ? data.publicRepos : null,
          followers: typeof data.followers === "number" ? data.followers : null,
          following: typeof data.following === "number" ? data.following : null,
          location: data.location || null,
          fallback: Boolean(data.fallback),
        };
        setProfile(normalized);
        setClientCache(CACHE_KEY, normalized, normalized.fallback ? 10 * 60 * 1000 : SIX_HOURS_MS);
      })
      .catch(() => {
        // Keep clean default profile
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <a
      href={profile.htmlUrl}
      target="_blank"
      rel="noreferrer"
      className="group block rounded-2xl border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] hover:border-[#141413]/35 dark:hover:border-[#F4F3EF]/35 transition-colors p-4 sm:p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: Avatar + Identity */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <img
              src={profile.avatarUrl}
              alt={profile.name}
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover border border-[#E6E4DD] dark:border-[#2B2B33] bg-[#F3F1EB] dark:bg-[#1C1C22]"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#141413] dark:bg-[#F4F3EF] text-white dark:text-[#141413] ring-2 ring-white dark:ring-[#131316]"
            >
              <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current" aria-hidden="true">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
              </svg>
            </span>
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-display text-base sm:text-lg font-medium text-[#141413] dark:text-[#F4F3EF] truncate">
                {profile.name}
              </span>
              <span className="font-mono text-xs text-[#62605B] dark:text-[#9A9891] truncate">
                @{profile.login}
              </span>
            </div>

            {profile.bio && (
              <p className="text-xs text-[#62605B] dark:text-[#9A9891] line-clamp-1 sm:line-clamp-2 break-words">
                {profile.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891]">
              <span>Crafted on GitHub</span>
              {profile.publicRepos !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{profile.publicRepos} repos</span>
                </>
              )}
              {profile.followers !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{profile.followers} followers</span>
                </>
              )}
              {profile.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {profile.location}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Clean GitHub Profile CTA */}
        <div className="flex items-center justify-end shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-[#FAF9F6] dark:bg-[#0B0B0C] text-xs font-medium text-[#141413] dark:text-[#F4F3EF] group-hover:bg-[#141413] group-hover:text-white dark:group-hover:bg-[#F4F3EF] dark:group-hover:text-[#141413] group-hover:border-transparent transition-colors whitespace-nowrap">
            <span>GitHub Profile</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </a>
  );
};
