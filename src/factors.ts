// Code values of EN 1995-1-1 that are not nationally determined.
export type Duration = "permanent" | "long-term" | "medium-term" | "short-term" | "instantaneous";
export type ServiceClass = 1 | 2 | 3;

// Table 3.1, solid timber (EN 14081-1)
const KMOD_SOLID: Record<ServiceClass, Record<Duration, number>> = {
  1: { permanent: 0.6, "long-term": 0.7, "medium-term": 0.8, "short-term": 0.9, instantaneous: 1.1 },
  2: { permanent: 0.6, "long-term": 0.7, "medium-term": 0.8, "short-term": 0.9, instantaneous: 1.1 },
  3: { permanent: 0.5, "long-term": 0.55, "medium-term": 0.65, "short-term": 0.7, instantaneous: 0.9 },
};

export const kmodSolid = (serviceClass: ServiceClass, duration: Duration) =>
  KMOD_SOLID[serviceClass][duration];
