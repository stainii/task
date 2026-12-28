package be.stijnhooft.task.backend.contextmove;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class ContextMoveListTest {

    private static final String ID = "11111111-1111-1111-1111-111111111111";

    @Test
    void readsAnIdAndAContextPerLine() {
        var list = ContextMoveList.parse(List.of("# approved", "", ID + ", Bed, bath "));

        assertThat(list.contexts()).containsExactly(Map.entry(UUID.fromString(ID), "Bed, bath"));
    }

    @ParameterizedTest
    @ValueSource(strings = {ID, ID + ",", ID + ",  ", "secret,Guitar"})
    void refusesAnUnusableLineWithoutRepeatingIt(String line) {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ContextMoveList.parse(List.of("# approved", line)))
                .withMessageStartingWith("Line 2 ")
                .withMessageNotContaining("secret");
    }

    @Test
    void refusesAnIdThatIsListedTwice() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ContextMoveList.parse(List.of(ID + ",Guitar", ID + ",Piano")))
                .withMessageContaining("Line 2");
    }
}
