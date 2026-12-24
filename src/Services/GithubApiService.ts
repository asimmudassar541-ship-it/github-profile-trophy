import { GithubRepository } from "../Repository/GithubRepository.ts";
import {
  GitHubUserActivity,
  GitHubUserAll,
  GitHubUserAllBase,
  GitHubUserIssue,
  GitHubUserPullRequest,
  GitHubUserRepository,
  UserInfo,
} from "../user_info.ts";

import {
  queryUserActivity,
  queryUserAll,
  queryUserContributions,
  queryUserIssue,
  queryUserPullRequest,
  queryUserRepository,
} from "../Schemas/index.ts";

import { Retry } from "../Helpers/Retry.ts";
import { CONSTANTS } from "../utils.ts";
import { EServiceKindError, ServiceError } from "../Types/index.ts";
import { Logger } from "../Helpers/Logger.ts";
import { requestGithubData } from "./request.ts";

// GitHub tokens
export const TOKENS = [
  Deno.env.get("GITHUB_TOKEN1"),
  Deno.env.get("GITHUB_TOKEN2"),
];

type ContributionResult = {
    contributionsCollection: {
    totalCommitContributions: number;
    restrictedContributionsCount: number;
    totalPullRequestReviewContributions: number;
    hasAnyRestrictedContributions: boolean;
    earliestRestrictedContributionDate: string | null;
    latestRestrictedContributionDate: string | null;
    contributionCalendar: {
    totalContributions: number;
    };
  };
};
export class GithubApiService extends GithubRepository {
  async requestUserAll(
    username: string,
  ): Promise<GitHubUserAll | ServiceError> {
    // Fetch profile, repositories, issues and other basic information
    const userData = await this.executeQuery<GitHubUserAllBase>(
      queryUserAll,
      { username },
    );

    if (userData instanceof ServiceError) {
      return userData;
    }

    // Lifetime contribution calculation starts here
    const startDate = new Date("2025-09-26T00:00:00.000Z");
    const currentDate = new Date();

    const MAX_RANGE_MS = 364 * 24 * 60 * 60 * 1000;

    let totalCommits = 0;
    let totalRestrictedContributions = 0;
    let totalReviews = 0;

    let periodStart = startDate.getTime();

    while (periodStart <= currentDate.getTime()) {
      const periodEnd = Math.min(
        periodStart + MAX_RANGE_MS,
        currentDate.getTime(),
      );

      const contributionData = await this.executeQuery<ContributionResult>(

       



        queryUserContributions,
        {
          username,
          from: new Date(periodStart).toISOString(),
          to: new Date(periodEnd).toISOString(),
        },
      );

      if (contributionData instanceof ServiceError) {
        return contributionData;
      }





        console.log("Contribution period:", {
  from: new Date(periodStart).toISOString(),
  to: new Date(periodEnd).toISOString(),

  commits:
    contributionData.contributionsCollection.totalCommitContributions,

  restricted:
    contributionData.contributionsCollection.restrictedContributionsCount,

  hasRestricted:
    contributionData.contributionsCollection.hasAnyRestrictedContributions,

  earliestRestricted:
    contributionData.contributionsCollection.earliestRestrictedContributionDate,

  latestRestricted:
    contributionData.contributionsCollection.latestRestrictedContributionDate,

  calendarTotal:
    contributionData.contributionsCollection.contributionCalendar
      .totalContributions,
});



      totalCommits +=
        contributionData.contributionsCollection.totalCommitContributions;

      totalRestrictedContributions +=
        contributionData.contributionsCollection.restrictedContributionsCount;

      totalReviews += contributionData.contributionsCollection
        .totalPullRequestReviewContributions;

      // Move to the next period without overlapping dates
      periodStart = periodEnd + 1;
    }




       console.log("FINAL CONTRIBUTION TOTAL:", {
  startDate: "2025-09-26",
  endDate: currentDate.toISOString(),
  totalCommits,
  totalRestrictedContributions,
});




    // Combine basic user data with calculated contributions
    const combinedData: GitHubUserAll = {
      ...userData,
      contributionsCollection: {
        totalCommitContributions: totalCommits,
        restrictedContributionsCount: totalRestrictedContributions,
        totalPullRequestReviewContributions: totalReviews,
      },
    };

    return combinedData;
  }

  async requestUserRepository(
    username: string,
  ): Promise<GitHubUserRepository | ServiceError> {
    return await this.executeQuery<GitHubUserRepository>(
      queryUserRepository,
      { username },
    );
  }

  async requestUserActivity(
    username: string,
  ): Promise<GitHubUserActivity | ServiceError> {
    return await this.executeQuery<GitHubUserActivity>(
      queryUserActivity,
      { username },
    );
  }

  async requestUserIssue(
    username: string,
  ): Promise<GitHubUserIssue | ServiceError> {
    return await this.executeQuery<GitHubUserIssue>(
      queryUserIssue,
      { username },
    );
  }

  async requestUserPullRequest(
    username: string,
  ): Promise<GitHubUserPullRequest | ServiceError> {
    return await this.executeQuery<GitHubUserPullRequest>(
      queryUserPullRequest,
      { username },
    );
  }

  async requestUserInfo(
    username: string,
  ): Promise<UserInfo | ServiceError> {
    try {
      const result = await this.requestUserAll(username);

      if (result instanceof ServiceError) {
        return result;
      }

      return UserInfo.fromCombined(result);
    } catch {
      Logger.error(
        `Error fetching user info for username: ${username}`,
      );

      return new ServiceError(
        "Not found",
        EServiceKindError.NOT_FOUND,
      );
    }
  }

  async executeQuery<T = unknown>(
    query: string,
    variables: { [key: string]: string },
  ) {
    try {
      const retry = new Retry(
        TOKENS.length,
        CONSTANTS.DEFAULT_GITHUB_RETRY_DELAY,
      );

      return await retry.fetch<T>(async ({ attempt }) => {
        return await requestGithubData(
          query,
          variables,
          TOKENS[attempt],
        );
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.cause instanceof ServiceError
      ) {
        Logger.error(error.cause.message);
        return error.cause;
      }

      if (error instanceof Error && error.cause) {
        Logger.error(
          JSON.stringify(error.cause, null, 2),
        );
      } else {
        Logger.error(error);
      }

      return new ServiceError(
        "not found",
        EServiceKindError.NOT_FOUND,
      );
    }
  }
}
