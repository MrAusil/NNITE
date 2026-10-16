export {};

declare module "fabric" {
  interface FabricObjectProps {
    id?: string;
    name?: string;
    locked?: boolean;
    nite?: Record<string, unknown>;
  }
  interface SerializedObjectProps {
    id?: string;
    name?: string;
    locked?: boolean;
    nite?: Record<string, unknown>;
  }
  interface FabricObject {
    id?: string;
    name?: string;
    locked?: boolean;
    nite?: Record<string, unknown>;
  }
  interface GroupProps {
    id?: string;
    name?: string;
    locked?: boolean;
    nite?: Record<string, unknown>;
  }
}
