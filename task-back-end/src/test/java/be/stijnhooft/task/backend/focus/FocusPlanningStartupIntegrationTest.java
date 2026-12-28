package be.stijnhooft.task.backend.focus;

import be.stijnhooft.task.backend.AbstractIntegrationTestCases;
import be.stijnhooft.task.backend.focus.service.FocusPlanner;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

/// The one context where the planning schedule is on. It proves that starting the application plans;
/// what planning does is `FocusModuleIntegrationTest`'s.
@SpringBootTest(properties = "task.focus-planning.enabled=true")
class FocusPlanningStartupIntegrationTest extends AbstractIntegrationTestCases {

    @MockitoBean
    private FocusPlanner focusPlanner;

    @Test
    void startingTheApplicationPlans() {
        verify(focusPlanner, timeout(20_000)).plan();
    }
}
