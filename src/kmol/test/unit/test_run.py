from types import SimpleNamespace
from unittest.mock import patch

import pytest

import optuna
from kmol.run import Executor


def test_failed_optuna_trial_raises_instead_of_returning_a_score():
    executor = Executor(config=SimpleNamespace(target_metric="accuracy"))
    error = RuntimeError("training failed")

    with patch.object(Executor, "train", side_effect=error):
        with patch("kmol.run.logging.error") as log_error:
            with pytest.raises(RuntimeError, match="training failed"):
                study = optuna.create_study(direction="maximize")
                study.optimize(lambda _: executor._Executor__run_trial(SimpleNamespace()), n_trials=1)

    log_error.assert_called_once_with("[Trial Failed] training failed")
    assert study.trials[0].state == optuna.trial.TrialState.FAIL
