/** Stand-in for expo-router, so screens can be tested on their own. */
export const router = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissAll: jest.fn(), canGoBack: () => true };
export const params: Record<string, string> = {};

export const routerMock = {
  useRouter: () => router,
  router,
  useLocalSearchParams: () => params,
};

export function resetRouter(next: Record<string, string> = {}) {
  Object.values(router).forEach((fn) => 'mockClear' in fn && (fn as jest.Mock).mockClear());
  Object.keys(params).forEach((key) => delete params[key]);
  Object.assign(params, next);
}
