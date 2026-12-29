import type { ResourceType } from '../db/schema.ts';

export interface RecommendationTemplate {
  activityTitle: string;
  description: string;
  resourceType: ResourceType;
}

const SUBJECT_BANKS: Record<string, RecommendationTemplate[]> = {
  dbms: [
    {
      activityTitle: 'Revise DBMS fundamentals',
      description: 'Review relational schema design, primary/foreign keys, integrity constraints, and ACID transaction principles.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Study database normalization',
      description: 'Work through 1NF, 2NF, 3NF, and BCNF decomposition examples using real college entity tables.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Practice SQL queries',
      description: 'Complete hands-on exercises covering JOINs, GROUP BY aggregations, subqueries, and indexing.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Complete DBMS exercises',
      description: 'Solve past internal assessment problems on ER diagrams, relational algebra, and concurrency control.',
      resourceType: 'Exercise',
    },
  ],
  python: [
    {
      activityTitle: 'Review Python basics and syntax',
      description: 'Strengthen core concepts including variables, data types, loops, conditionals, and function scope.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice core data structures',
      description: 'Write programs using lists, tuples, dictionaries, sets, and list comprehensions on sample inputs.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Complete programming exercises',
      description: 'Build small CLI scripts covering file I/O, exception handling, and object-oriented classes.',
      resourceType: 'Exercise',
    },
    {
      activityTitle: 'Walk through guided coding labs',
      description: 'Debug step-by-step trace exercises to identify common logic and indentation mistakes.',
      resourceType: 'Reading',
    },
  ],
  java: [
    {
      activityTitle: 'Revise OOP fundamentals in Java',
      description: 'Revisit encapsulation, inheritance, polymorphism, abstract classes, and interfaces with diagrams.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice Java Collections and streams',
      description: 'Implement ArrayList, HashMap, HashSet, and sorting comparators across practical problem sets.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Study exception handling and multithreading',
      description: 'Review checked vs unchecked exceptions, try-with-resources, and basic thread lifecycle concepts.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Complete lab coding drills',
      description: 'Solve 10 structured Java programming assignments simulating semester practical exam questions.',
      resourceType: 'Exercise',
    },
  ],
  'data structures': [
    {
      activityTitle: 'Review linear data structures',
      description: 'Trace push/pop/enqueue operations on arrays, linked lists, stacks, and queues manually.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice tree and graph traversals',
      description: 'Code BFS, DFS, binary search tree insertion, and balancing rotations from scratch.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Study time and space complexity',
      description: 'Compare Big-O bounds for sorting and searching algorithms using comparison tables.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Solve weekly algorithm exercises',
      description: 'Work through graded problem sets emphasizing recursion, dynamic programming basics, and hashing.',
      resourceType: 'Exercise',
    },
  ],
  'computer networks': [
    {
      activityTitle: 'Revise OSI and TCP/IP layers',
      description: 'Map protocols, headers, and PDU responsibilities across all seven layers of the OSI reference model.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice IP subnetting drills',
      description: 'Calculate network addresses, CIDR masks, broadcast IDs, and usable host ranges step by step.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Study routing and congestion control',
      description: 'Review distance-vector vs link-state routing, TCP three-way handshake, and sliding window protocols.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Complete packet-flow exercises',
      description: 'Trace end-to-end DNS, HTTP, and ARP request-response exchanges on lab topologies.',
      resourceType: 'Exercise',
    },
  ],
  'operating systems': [
    {
      activityTitle: 'Revise process scheduling algorithms',
      description: 'Trace FCFS, SJF, Priority, and Round Robin Gantt charts calculating waiting and turnaround times.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice deadlock and synchronization',
      description: 'Work through Banker’s algorithm matrices, semaphores, and producer-consumer patterns.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Study paging and virtual memory',
      description: 'Compare FIFO, LRU, and Optimal page replacement policies on standard reference strings.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Complete OS numerical problem sets',
      description: 'Solve memory allocation, disk scheduling, and CPU utilization exam questions.',
      resourceType: 'Exercise',
    },
  ],
  'machine learning': [
    {
      activityTitle: 'Revise ML preprocessing workflows',
      description: 'Review feature scaling, missing value handling, train/test splitting, and cross-validation hygiene.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice supervised model evaluation',
      description: 'Interpret confusion matrices, precision, recall, F1-score, ROC-AUC, and regression residuals.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Study bias-variance tradeoff',
      description: 'Analyze overfitting vs underfitting curves and apply L1/L2 regularization techniques.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Complete hands-on notebook exercises',
      description: 'Train and compare linear regression, decision trees, and k-NN classifiers on small datasets.',
      resourceType: 'Exercise',
    },
  ],
  mathematics: [
    {
      activityTitle: 'Revise foundational theorems',
      description: 'Review linear algebra operations, probability distributions, and discrete math proof structures.',
      resourceType: 'Revision',
    },
    {
      activityTitle: 'Practice worked numerical sets',
      description: 'Complete graded problem sets covering matrices, eigenvalues, combinatorics, and recurrence relations.',
      resourceType: 'Practice',
    },
    {
      activityTitle: 'Study formula summary sheets',
      description: 'Consolidate key identities and edge cases from lecture notes before attempting timed quizzes.',
      resourceType: 'Reading',
    },
    {
      activityTitle: 'Complete mock diagnostic tests',
      description: 'Attempt past paper questions under exam timing to track step-by-step accuracy.',
      resourceType: 'Exercise',
    },
  ],
};

export function getRecommendationsForGap(
  subjectName: string,
  topicName: string | null,
): RecommendationTemplate[] {
  if (topicName && topicName.trim().length > 0) {
    const cleanTopic = topicName.trim();
    return [
      {
        activityTitle: `Revise ${cleanTopic} fundamentals`,
        description: `Review core lecture notes and worked definitions for ${cleanTopic} in ${subjectName}.`,
        resourceType: 'Revision',
      },
      {
        activityTitle: `Practice ${cleanTopic} problems`,
        description: `Complete targeted practice exercises focused specifically on ${cleanTopic} before progressing.`,
        resourceType: 'Practice',
      },
      {
        activityTitle: `Verify mastery with a topic quiz`,
        description: `Attempt a short self-check assessment on ${cleanTopic} to confirm the gap is closed.`,
        resourceType: 'Exercise',
      },
    ];
  }

  const normalized = subjectName.trim().toLowerCase();
  for (const [key, templates] of Object.entries(SUBJECT_BANKS)) {
    if (normalized === key || normalized.includes(key)) {
      return templates;
    }
  }

  return [
    {
      activityTitle: `Revise ${subjectName} fundamentals`,
      description: `Review core concepts, lecture summaries, and key definitions for ${subjectName}.`,
      resourceType: 'Revision',
    },
    {
      activityTitle: `Study ${subjectName} core modules`,
      description: `Read annotated syllabus notes and focus on chapters carrying the highest internal weightage.`,
      resourceType: 'Reading',
    },
    {
      activityTitle: `Practice ${subjectName} problem sets`,
      description: `Solve structured worksheet questions to strengthen application accuracy in ${subjectName}.`,
      resourceType: 'Practice',
    },
    {
      activityTitle: `Complete ${subjectName} revision exercises`,
      description: `Attempt previous semester assessments and review solutions with faculty feedback.`,
      resourceType: 'Exercise',
    },
  ];
}
