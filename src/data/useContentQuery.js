import { useCallback, useEffect, useState } from "react";

function useContentQuery(query, queryKey) {
  const [requestNumber, setRequestNumber] = useState(0);
  const [state, setState] = useState({
    data: null,
    error: null,
    isLoading: false,
    query: null,
    queryKey: null,
    requestNumber: -1,
  });

  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(() => query(queryKey))
      .then((data) => {
        if (active) {
          setState({
            data,
            error: null,
            isLoading: false,
            query,
            queryKey,
            requestNumber,
          });
        }
      })
      .catch((error) => {
        if (active) {
          setState({
            data: null,
            error,
            isLoading: false,
            query,
            queryKey,
            requestNumber,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [query, queryKey, requestNumber]);

  const retry = useCallback(() => {
    setRequestNumber((previous) => previous + 1);
  }, []);

  const isCurrentQuery =
    state.query === query &&
    state.queryKey === queryKey &&
    state.requestNumber === requestNumber;

  return {
    data: isCurrentQuery ? state.data : null,
    error: isCurrentQuery ? state.error : null,
    isLoading: !isCurrentQuery || state.isLoading,
    retry,
  };
}

export default useContentQuery;
